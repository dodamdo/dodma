const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_non_mm_account_oi', async (req) => {
        try {
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            let oResult = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            /**
             * pl.wideview_non_mm_view/pl.wideview_account_non_mm_view [Non-mm]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 Non-mm비용 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_non_mm_view;
            const pl_account_view = db.entities('pl').wideview_account_non_mm_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 view
             */
            const org_full_level = db.entities('common').org_full_level_view;
            /**
             * common.account_view [Account정보]
             * Account 조회 view
             */
            const account_view = db.entities('common').account_view
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            let i_index = Number(month) === 12 ? 12 : Number(month) + 1
            let aForecastSale = [],
                aForecastMargin = [];

            // month 파라미터 이후 매출, 마진 누계 데이터 (미확보) 
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
                aForecastMargin.push(`margin_m${i}_amt`);
            }

            // month 파라미터가 12일 경우 미확보 값 0으로 설정
            let s_forecast_sale = Number(month) === 12 ? 0 : aForecastSale.join(" + "),
                s_forecast_margin = Number(month) === 12 ? 0 : aForecastMargin.join(" + ")
            
            /**
             * Non-mm 조회용 SELECT 컬럼
             * 연도, Account 코드, 확보 / 미확보 매출, 마진
             * 조건 - 연도, Delivery 구분자, 데이터 타입
             */
            const pl_col_list = [
                'year',
                'biz_tp_account_cd',
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then ${s_forecast_margin} else 0 end) as not_secured_margin`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
                `sum(case when src_type = 'D' then 0 else margin_year_amt end) as secured_margin`
            ];
            const pl_where_conditions = { 'is_delivery': true, 'src_type': { '!=': 'WO' }, and: {...date_condition} };
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'lv3_ccorg_cd', 'org_ccorg_cd', 'org_tp'])
                .where({ 'org_id': org_id, 'org_tag': req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';

            //조직 정보를 where 조건에 추가
            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;

            // 조직정보에 따라 조회 view 변경
            let pl_view = pl_org_view
            if (!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')) {
                pl_view = pl_account_view
            }

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_column = pl_col_list;
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let pl_groupBy = pl_groupBy_cols;

            // DB 쿼리 실행 (병렬)
            const [pl_data, account_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']).where({'tag' : req.data?.tag})
            ]);

            // pl 데이터가 없을 경우 빈배열 return 
            if (!pl_data.length) {
                return []
            }

            // 데이터 연도별로 filter
            const curr_pl = pl_data.filter(o_pl => o_pl.year === year),
                  last_pl = pl_data.filter(o_pl => o_pl.year === last_year);

            let o_result = {}

            // 총합 데이터
            let o_total = {
                'sale': { display_order: 1, item_order: 1, account_nm: '합계', account_cd: 'total', type: "매출" },
                'margin': { display_order: 1, item_order: 2, account_nm: '합계', account_cd: 'total', type: "마진" },
                'margin_rate': { display_order: 1, item_order: 3, account_nm: '합계', account_cd: 'total', type: "마진율" }
            }

            // 매출
            o_total[`sale`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale + oData.not_secured_sale, 0)
            o_total[`sale`]['last_forecast_value'] = last_pl.reduce((iSum, oData) => iSum += oData.secured_sale + oData.not_secured_sale, 0)
            o_total[`sale`]['yoy'] = o_total[`sale`]['forecast_value'] - o_total[`sale`]['last_forecast_value']

            // 마진
            o_total[`margin`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_margin, 0)
            o_total[`margin`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_margin, 0)
            o_total[`margin`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_margin + oData.not_secured_margin, 0)
            o_total[`margin`]['last_forecast_value'] = last_pl.reduce((iSum, oData) => iSum += oData.secured_margin + oData.not_secured_margin, 0)
            o_total[`margin`]['yoy'] = o_total[`margin`]['forecast_value'] - o_total[`margin`]['last_forecast_value']

            // 마진율
            o_total['margin_rate']['secured_value'] = o_total[`sale`]['secured_value'] === 0 ? 0 : o_total[`margin`]['secured_value'] / o_total[`sale`]['secured_value']
            o_total['margin_rate']['not_secured_value'] = o_total[`sale`]['not_secured_value'] === 0 ? 0 : o_total[`margin`]['not_secured_value'] / o_total[`sale`]['not_secured_value']
            o_total['margin_rate']['forecast_value'] = o_total[`sale`]['forecast_value'] === 0 ? 0 : o_total[`margin`]['forecast_value'] / o_total[`sale`]['forecast_value']
            o_total['margin_rate']['last_forecast_value'] = o_total[`sale`]['last_forecast_value'] === 0 ? 0 : o_total[`margin`]['last_forecast_value'] / o_total[`sale`]['last_forecast_value']
            o_total[`margin_rate`]['yoy'] = o_total['margin_rate']['forecast_value'] - o_total['margin_rate']['last_forecast_value']

            // 데이터를 Account 별로 정리
            account_data.forEach(account => {
                let o_pl = curr_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                let o_last_pl = last_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                if (!o_result[`${account.biz_tp_account_cd}_sale`]) {
                    o_result[`${account.biz_tp_account_cd}_sale`] = { display_order: account.sort_order + 1, item_order: 1, account_nm: account.biz_tp_account_nm, account_cd: account.biz_tp_account_cd, type: "매출" }
                    o_result[`${account.biz_tp_account_cd}_margin`] = { display_order: account.sort_order + 1, item_order: 2, account_nm: account.biz_tp_account_nm, account_cd: account.biz_tp_account_cd, type: "마진" }
                    o_result[`${account.biz_tp_account_cd}_margin_rate`] = { display_order: account.sort_order + 1, item_order: 3, account_nm: account.biz_tp_account_nm, account_cd: account.biz_tp_account_cd, type: "마진율" }
                }

                // 매출
                o_result[`${account.biz_tp_account_cd}_sale`]['secured_value'] = (o_pl?.secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value'] = (o_pl?.not_secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] = (o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['last_forecast_value'] = (o_last_pl?.secured_sale ?? 0) + (o_last_pl?.not_secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['yoy'] = o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] - o_result[`${account.biz_tp_account_cd}_sale`]['last_forecast_value']

                // 마진
                o_result[`${account.biz_tp_account_cd}_margin`]['secured_value'] = (o_pl?.secured_margin ?? 0)
                o_result[`${account.biz_tp_account_cd}_margin`]['not_secured_value'] = (o_pl?.not_secured_margin ?? 0)
                o_result[`${account.biz_tp_account_cd}_margin`]['forecast_value'] = (o_pl?.secured_margin ?? 0) + (o_pl?.not_secured_margin ?? 0)
                o_result[`${account.biz_tp_account_cd}_margin`]['last_forecast_value'] = (o_last_pl?.secured_margin ?? 0) + (o_last_pl?.not_secured_margin ?? 0)
                o_result[`${account.biz_tp_account_cd}_margin`]['yoy'] = o_result[`${account.biz_tp_account_cd}_margin`]['forecast_value'] - o_result[`${account.biz_tp_account_cd}_margin`]['last_forecast_value']

                // 마진율
                o_result[`${account.biz_tp_account_cd}_margin_rate`]['secured_value'] = o_result[`${account.biz_tp_account_cd}_sale`]['secured_value'] === 0 ? 0 : o_result[`${account.biz_tp_account_cd}_margin`]['secured_value'] / o_result[`${account.biz_tp_account_cd}_sale`]['secured_value']
                o_result[`${account.biz_tp_account_cd}_margin_rate`]['not_secured_value'] = o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value'] === 0 ? 0 : o_result[`${account.biz_tp_account_cd}_margin`]['not_secured_value'] / o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value']
                o_result[`${account.biz_tp_account_cd}_margin_rate`]['forecast_value'] = o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] === 0 ? 0 : o_result[`${account.biz_tp_account_cd}_margin`]['forecast_value'] / o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value']
                o_result[`${account.biz_tp_account_cd}_margin_rate`]['last_forecast_value'] = o_result[`${account.biz_tp_account_cd}_sale`]['last_forecast_value'] === 0 ? 0 : o_result[`${account.biz_tp_account_cd}_margin`]['last_forecast_value'] / o_result[`${account.biz_tp_account_cd}_sale`]['last_forecast_value']
                o_result[`${account.biz_tp_account_cd}_margin_rate`]['yoy'] = o_result[`${account.biz_tp_account_cd}_margin_rate`]['forecast_value'] - o_result[`${account.biz_tp_account_cd}_margin_rate`]['last_forecast_value']

            })

            // 객체 데이터를 배열로 변경
            const a_result = Object.values(o_result)
            const a_total = Object.values(o_total);

            oResult.push(...a_total, ...a_result);

            /**
            * display_order, item_order기준 오름차순으로 정렬
            */
            let a_sort_field = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];

            oResult = sort_array(oResult,a_sort_field)

            return oResult;
        } catch (error) {
            console.error(error);
            return { code: error.code, message: error.message, isError: true }
        }
    });
}