const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_non_mm_lob_oi', async (req) => {
        try{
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
             * pl.wideview_non_mm_view / pl.wideview_account_non_mm_view [Non-mm]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 Non-mm비용 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_non_mm_view;
            const pl_account_view = db.entities('pl').wideview_account_non_mm_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            
            /**
             * common.code_header
             * 코드 헤더 테이블
             */
            const code_header = db.entities('common').code_header;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            // month 파라미터 이후 매출, 마진 누계데이터 (미확보) 
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = [], 
                aForecastMargin = [];
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
                aForecastMargin.push(`margin_m${i}_amt`);
            }
            
            // month 파라미터가 12 일 경우 미확보 데이터 0으로 설정
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + "),
                s_forecast_margin = Number(month) === 12? 0 : aForecastMargin.join(" + ")

            /**
             * Non-mm 조회
             * 연도, 비지니스 도메인2(LOB 코드), 확보 매출/마진, 미확보 매출/마진
             * 조건 - 연도, Delivery 구분자, 데이터타입
             */
            const pl_col_list = [
                'year', 'bd_n2_cd',
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then ${s_forecast_margin} else 0 end) as not_secured_margin`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
                `sum(case when src_type = 'D' then 0 else margin_year_amt end) as secured_margin`
            ];
            const pl_where_conditions = { 'is_delivery': true, 'src_type': { '!=':'WA'}, and: {...date_condition}};
            const pl_groupBy_cols = ['year', 'bd_n2_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'lv3_ccorg_cd', 'org_ccorg_cd','org_tp'])
                .where({ 'org_id': org_id, 'org_tag': req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level+'_id';
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;

            // 조직 정보에 따라 조회 view 변경
            let pl_view = pl_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
            }

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_column = pl_col_list;
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let pl_groupBy = pl_groupBy_cols;

            // DB 쿼리 실행 (병렬)
            const [pl_data, code_item_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(code_header).where({ category: "BD2" }).columns(header => { header.items(item => { item.name, item.value, item.sort_order }) })
            ]);

            const a_code_item = code_item_data[0].items

            // pl데이터가 없을 경우 빈배열 return 
            if(!pl_data.length){
                return []
            }

            // 데이터를 연도별로 filter
            const a_curr_pl = pl_data.filter(pl => pl.year === year),
                a_last_pl = pl_data.filter(pl => pl.year === last_year)

            let o_result = {}
            
            // 합계 데이터
            let o_total = {
                'sale':{"display_order": 0, "item_order" : 1, "type": "매출", "org_id":"합계", "org_name" : '합계'},
                'margin':{"display_order": 0, "item_order" : 2, "type": "마진", "org_id":"합계", "org_name" : '합계'},
                'margin_rate':{"display_order": 0, "item_order" : 3, "type": "마진율", "org_id":"합계", "org_name" : '합계'}
            }
            
            // 매출
            o_total[`sale`]['curr_secured_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['curr_not_secured_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['curr_forecast_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_total[`sale`]['last_secured_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['last_not_secured_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['last_forecast_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_total[`sale`]['yoy'] = o_total[`sale`]['curr_forecast_value'] - o_total[`sale`]['last_forecast_value']

            // 마진
            o_total[`margin`]['curr_secured_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.secured_margin, 0)
            o_total[`margin`]['curr_not_secured_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_margin, 0)
            o_total[`margin`]['curr_forecast_value'] = a_curr_pl.reduce((iSum, oData) => iSum += oData.secured_margin+oData.not_secured_margin, 0)
            o_total[`margin`]['last_secured_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.secured_margin, 0)
            o_total[`margin`]['last_not_secured_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.not_secured_margin, 0)
            o_total[`margin`]['last_forecast_value'] = a_last_pl.reduce((iSum, oData) => iSum += oData.secured_margin+oData.not_secured_margin, 0)
            o_total[`margin`]['yoy'] = o_total[`margin`]['curr_forecast_value'] - o_total[`margin`]['last_forecast_value']

            // 마진율
            o_total['margin_rate']['curr_secured_value'] = o_total[`sale`]['curr_secured_value'] === 0 ? 0 : o_total[`margin`]['curr_secured_value']/o_total[`sale`]['curr_secured_value']
            o_total['margin_rate']['curr_not_secured_value'] = o_total[`sale`]['curr_not_secured_value'] === 0 ? 0 : o_total[`margin`]['curr_not_secured_value']/o_total[`sale`]['curr_not_secured_value']
            o_total['margin_rate']['curr_forecast_value'] = o_total[`sale`]['curr_forecast_value'] === 0 ? 0 : o_total[`margin`]['curr_forecast_value']/o_total[`sale`]['curr_forecast_value']
            o_total['margin_rate']['last_secured_value'] = o_total[`sale`]['last_secured_value'] === 0 ? 0 : o_total[`margin`]['last_secured_value']/o_total[`sale`]['last_secured_value']
            o_total['margin_rate']['last_not_secured_value'] = o_total[`sale`]['last_not_secured_value'] === 0 ? 0 : o_total[`margin`]['last_not_secured_value']/o_total[`sale`]['last_not_secured_value']
            o_total['margin_rate']['last_forecast_value'] = o_total[`sale`]['last_forecast_value'] === 0 ? 0 : o_total[`margin`]['last_forecast_value']/o_total[`sale`]['last_forecast_value']
            o_total[`margin_rate`]['yoy'] = o_total['margin_rate']['curr_forecast_value'] - o_total['margin_rate']['last_forecast_value']
            
            // 데이터를 LOB별로 정리
            a_code_item.forEach(code => {
                let o_curr_pl = a_curr_pl.find(pl => pl.bd_n2_cd === code.name);
                let o_last_pl = a_last_pl.find(pl => pl.bd_n2_cd === code.name);
                if(!o_result[`${code.value}_sale`]){
                    o_result[`${code.value}_sale`]={display_order : code.sort_order, item_order : 1, org_name : code.value, org_id : code.name, type: "매출"}
                    o_result[`${code.value}_margin`]={display_order : code.sort_order, item_order : 2, org_name : code.value, org_id : code.name, type: "마진"}
                    o_result[`${code.value}_margin_rate`]={display_order : code.sort_order, item_order : 3, org_name : code.value, org_id : code.name, type: "마진율"}
                }

                // 매출
                o_result[`${code.value}_sale`]['curr_secured_value'] = (o_curr_pl?.secured_sale ?? 0)
                o_result[`${code.value}_sale`]['curr_not_secured_value'] = (o_curr_pl?.not_secured_sale ?? 0)
                o_result[`${code.value}_sale`]['curr_forecast_value'] = (o_curr_pl?.secured_sale ?? 0) + (o_curr_pl?.not_secured_sale ?? 0)
                o_result[`${code.value}_sale`]['last_secured_value'] = (o_last_pl?.secured_sale ?? 0)
                o_result[`${code.value}_sale`]['last_not_secured_value'] = (o_last_pl?.not_secured_sale ?? 0)
                o_result[`${code.value}_sale`]['last_forecast_value'] = (o_last_pl?.secured_sale ?? 0) + (o_last_pl?.not_secured_sale ?? 0)
                o_result[`${code.value}_sale`]['yoy'] = o_result[`${code.value}_sale`]['curr_forecast_value'] - o_result[`${code.value}_sale`]['last_forecast_value']

                // 마진
                o_result[`${code.value}_margin`]['curr_secured_value'] = (o_curr_pl?.secured_margin ?? 0)
                o_result[`${code.value}_margin`]['curr_not_secured_value'] = (o_curr_pl?.not_secured_margin ?? 0)
                o_result[`${code.value}_margin`]['curr_forecast_value'] = (o_curr_pl?.secured_margin ?? 0) + (o_curr_pl?.not_secured_margin ?? 0)
                o_result[`${code.value}_margin`]['last_secured_value'] = (o_last_pl?.secured_margin ?? 0)
                o_result[`${code.value}_margin`]['last_not_secured_value'] = (o_last_pl?.not_secured_margin ?? 0)
                o_result[`${code.value}_margin`]['last_forecast_value'] = (o_last_pl?.secured_margin ?? 0) + (o_last_pl?.not_secured_margin ?? 0)
                o_result[`${code.value}_margin`]['yoy'] = o_result[`${code.value}_margin`]['curr_forecast_value'] - o_result[`${code.value}_margin`]['last_forecast_value']
                
                // 마진율
                o_result[`${code.value}_margin_rate`]['curr_secured_value'] = o_result[`${code.value}_sale`]['curr_secured_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['curr_secured_value']/o_result[`${code.value}_sale`]['curr_secured_value']
                o_result[`${code.value}_margin_rate`]['curr_not_secured_value'] = o_result[`${code.value}_sale`]['curr_not_secured_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['curr_not_secured_value']/o_result[`${code.value}_sale`]['curr_not_secured_value']
                o_result[`${code.value}_margin_rate`]['curr_forecast_value'] = o_result[`${code.value}_sale`]['curr_forecast_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['curr_forecast_value']/o_result[`${code.value}_sale`]['curr_forecast_value']
                o_result[`${code.value}_margin_rate`]['last_secured_value'] = o_result[`${code.value}_sale`]['last_secured_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['last_secured_value']/o_result[`${code.value}_sale`]['last_secured_value']
                o_result[`${code.value}_margin_rate`]['last_not_secured_value'] = o_result[`${code.value}_sale`]['last_not_secured_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['last_not_secured_value']/o_result[`${code.value}_sale`]['last_not_secured_value']
                o_result[`${code.value}_margin_rate`]['last_forecast_value'] = o_result[`${code.value}_sale`]['last_forecast_value'] === 0 ? 0 : o_result[`${code.value}_margin`]['last_forecast_value']/o_result[`${code.value}_sale`]['last_forecast_value']
                o_result[`${code.value}_margin_rate`]['yoy'] = o_result[`${code.value}_margin_rate`]['curr_forecast_value'] - o_result[`${code.value}_margin_rate`]['last_forecast_value']
            })

            // 객체데이터를 배열로 변경
            const a_result = Object.values(o_result)
            const a_total = Object.values(o_total)

            oResult.push(...a_total,...a_result)
            
            /**
            * display_order, item_order기준 오름차순으로 정렬
            */
            let aSortFields = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];

            oResult = sort_array(oResult, aSortFields)
            
            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}