const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_pl_sale_margin_account_detail', async (req) => {
        try {
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            const oResult = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            /**
             * pl.wideview_view [실적]
             */
            const pl_org_view = db.entities('pl').wideview_view;
            const pl_account_view = db.entities('pl').wideview_account_view;

            // 전년도 account 매출 
            const last_account_view = db.entities('pl').account_convert_view

            /**
             * common.org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;

            /**
             * common.account 정보
             */
            const common_account = db.entities('common').account_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, display_type } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': year, and: {month: {'>=':s_version_month}}} : {'year': year, 'month':s_version_month}

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'lv3_ccorg_cd', 'org_tp'])
                .where({ 'org_id': org_id, 'org_tag': req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;

            // 조직정보에 따른 조회 pl view 변경
            let pl_view = pl_org_view
            if (!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')) {
                pl_view = pl_account_view
            }

            // month 파라미터에 따른 미확보 column (month 파라미터 이후 월 데이터)
            let i_index = Number(month) === 12 ? 12 : Number(month) + 1
            let aForecastSale = [];
            let aTotalSale = [];
            for (let i = 1; i<=12; i++){
                if(i>=i_index){
                    aForecastSale.push(`sale_m${i}_amt`);
                }
                aTotalSale.push(`sale_m${i}_amt`);
            }

            // month파라미터가 12 일 경우 미확보 데이터 0으로 셋팅
            let s_forecast_sale = Number(month) === 12 ? 0 : aForecastSale.join(" + ");

            /**
             * pl 조회 컬럼
             * 확보(secured) 매출/마진, 미확보(not_secured) 매출/마진, 년도, account 코드
             * 조회 조건 - 년도, 데이터 속성이 WO(org)가 아닌 것
             */
            const pl_col_list = [
                'year',
                'biz_tp_account_cd',
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`
            ];
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];
            const pl_where_conditions = { ...date_condition, 'src_type': { '!=': 'WO' } };

            /**
             * 전년도 account 조회 컬럼
             * 년도, account 코드, 추정값
             */
            const last_account_col_list = [
                'year',
                'biz_tp_account_cd',
                `sum(${aForecastSale.join(" + ")}) as forecast_value`,
            ]
            const last_account_where_conditions = { 'year': last_year};
            const last_account_groupBy_cols = ['year','biz_tp_account_cd']

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let last_account_where = org_level === 'lv1' ? last_account_where_conditions : { ...last_account_where_conditions, [org_col_nm]: org_id };

            // DB 쿼리 실행 (병렬)
            const [query, account_data_query, account_query, target_query] = await Promise.all([
                SELECT.from(pl_view).columns(pl_col_list).where(pl_where).groupBy(...pl_groupBy_cols),
                SELECT.from(last_account_view).columns(last_account_col_list).where(last_account_where).groupBy(...last_account_groupBy_cols),
                SELECT.from(common_account).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']).where({'tag' : req.data?.tag}), // account 정보
                get_org_target(req,year,['A01'],'account'), // function에 있는 핸들러를 통해 목표값 불러옴 [ex) A01 = '매출']
            ]);
            // display_type 파라미터가 chart가 아니고 account 매출의 데이터가 없을 경우 빈배열 return 
            if (display_type !== 'chart' && !query.length && !account_data_query.length) {
                return []
            }

            let o_total = { "display_order": 0, "item_order": 1, "type":'매출', "account_nm": '합계', "account_cd": 'total', target: 0 }
            let o_result = {}

            // year가 2024일 경우
            if(year === '2024'){
                // 데이터를 년도별로 filter
                const curr_pl = account_data_query.filter(account =>  account.year === year);

                // 총합데이터
                o_total['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.forecast_value, 0)
                o_total['not_secured_value'] = 0
                o_total['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.forecast_value, 0)
                o_total['last_forecast_value'] = 0
                
                // 년도별로 분류한 데이터를 Account별로 정리
                account_query.forEach(account => {
                    let o_curr_pl = curr_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                    let o_target = target_query.find(target => target.biz_tp_account_cd === account.biz_tp_account_cd)
                    if (!o_result[`${account.biz_tp_account_cd}_sale`]) {
                        o_result[`${account.biz_tp_account_cd}_sale`] = {
                            display_order: account.sort_order+1,
                            item_order: 1,
                            type:"매출",
                            account_nm: account.biz_tp_account_nm,
                            account_cd: account.biz_tp_account_cd,
                        }
                    }
                    o_result[`${account.biz_tp_account_cd}_sale`]['secured_value'] = (o_curr_pl?.forecast_value ?? 0)
                    o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value'] = 0
                    o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] = (o_curr_pl?.forecast_value ?? 0)
                    o_result[`${account.biz_tp_account_cd}_sale`]['plan_ratio'] = (o_curr_pl?.forecast_value ?? 0) - ((o_target?.target_sale ?? 0)*100000000)
                    o_result[`${account.biz_tp_account_cd}_sale`]['yoy'] = (o_curr_pl?.forecast_value ?? 0)
    
                    o_total['target'] += (o_target?.target_sale ?? 0)
                })
            }else{
                // 데이터를 년도별로 filter
                const curr_pl = query,
                      last_pl = account_data_query.filter(account =>  account.year === last_year);
                      
                // 총합데이터
                o_total['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
                o_total['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
                o_total['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale + oData.not_secured_sale, 0)
                o_total['last_forecast_value'] = last_pl.reduce((iSum, oData) => iSum += oData.forecast_value, 0)
    
                // 년도별로 분류한 데이터를 Account별로 정리
                account_query.forEach(account => {
                    let o_curr_pl = curr_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                    let o_last_pl = last_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                    let o_target = target_query.find(target => target.biz_tp_account_cd === account.biz_tp_account_cd)
                    if (!o_result[`${account.biz_tp_account_cd}_sale`]) {
                        o_result[`${account.biz_tp_account_cd}_sale`] = {
                            display_order: account.sort_order,
                            item_order: 1,
                            type:"매출",
                            account_nm: account.biz_tp_account_nm,
                            account_cd: account.biz_tp_account_cd,
                        }
                    }
                    o_result[`${account.biz_tp_account_cd}_sale`]['secured_value'] = (o_curr_pl?.secured_sale ?? 0)
                    o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value'] = (o_curr_pl?.not_secured_sale ?? 0)
                    o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] = (o_curr_pl?.secured_sale ?? 0) + (o_curr_pl?.not_secured_sale ?? 0)
                    o_result[`${account.biz_tp_account_cd}_sale`]['plan_ratio'] = o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] - ((o_target?.target_sale ?? 0)*100000000)
                    o_result[`${account.biz_tp_account_cd}_sale`]['yoy'] = o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] - (o_last_pl?.forecast_value ?? 0)
    
                    o_total['target'] += (o_target?.target_sale ?? 0)
                })
            }

            // 합계 계획비, 전년비 계산
            o_total.plan_ratio = o_total.forecast_value - o_total.target * 100000000
            o_total.yoy = o_total.forecast_value - o_total.last_forecast_value

            // 객체를 배열로 변경
            let a_result = Object.values(o_result)

            /**
            * display_order, item_order기준 오름차순으로 정렬
            */
            let a_sort_field = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];
            a_result = sort_array(a_result,a_sort_field)

            oResult.push(o_total,...a_result)
            
            return oResult;
        } catch (error) {
            console.error(error);
            return { code: error.code, message: error.message, isError: true }
        }
    });
};