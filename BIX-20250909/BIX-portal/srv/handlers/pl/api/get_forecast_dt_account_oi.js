const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_dt_account_oi', async (req) => {
        try{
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
             * pl.wideview_dt_view [DT매출]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 DT매출비용 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_dt_view;
            const pl_account_view = db.entities('pl').wideview_account_dt_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 view
             */
            const org_full_level = db.entities('common').org_full_level_view;
            /**
             * common.account_view [Account 정보]
             * Account 정보 view
             */
            const account_view = db.entities('common').account_view
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            // month 파라미터 이후 월간 매출 데이터 (미확보)
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = [];
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
            }
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ");

            /**
             * DT 매출 조회용 SELECT 컬럼
             * 연도, Account 코드, 확보 / 미확보
             * 조건 - 연도, 데이터 타입
             */
            const dt_pl_col_list = [
                'year',
                'biz_tp_account_cd', 
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
            ];
            const dt_pl_where_conditions = { 'src_type': { '!=':'WO'}, and: {...date_condition}};
            const dt_pl_groupBy_cols = ['year','biz_tp_account_cd'];

            /**
             * +++++ TBD +++++
             * 권한 체크하여 사용자가 조회 가능한 조직인지 판별 후 코드 진행
             */

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'lv3_ccorg_cd', 'org_ccorg_cd','org_tp'])
                .where({ 'org_id': org_id, 'org_tag' : req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;
            
            // 조직정보에 따른 조회 view 변경
            let pl_view = pl_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
            }

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let dt_pl_column = dt_pl_col_list;
            let dt_pl_where = org_level === 'lv1' ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_col_nm]: org_id };
            let dt_pl_groupBy = dt_pl_groupBy_cols;

            // DB 쿼리 실행 (병렬)
            const [dt_pl_data, account_data,target_query] = await Promise.all([
                SELECT.from(pl_view).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd','biz_tp_account_nm','sort_order']).where({'tag' : req.data?.tag}),
                get_org_target(req,year,['B02'],'account'), // function의 핸들러를 통해서 필요한 목표값 불러옴 [ex) B02 = 'DT매출']
            ]);

            // pl 데이터가 없을 경우 빈배열 return 
            if(!dt_pl_data.length){
                return []
            }

            // 데이터를 연도별로 fitler
            const curr_pl = dt_pl_data.filter(o_pl => o_pl.year === year),
                  last_pl = dt_pl_data.filter(o_pl => o_pl.year === last_year);

            // 합계데이터
            let o_total = {
                'sale':{"display_order": 0, "type": "매출", "account_nm" : '합계', 'account_cd':'total', target:0},
            }
            // 매출
            o_total[`sale`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_total[`sale`]['last_forecast_value'] = last_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            
            // 데이터를 Account 코드 별로 정리
            let o_result = {}
            account_data.forEach(account => {
                let o_pl = curr_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                let o_last_pl = last_pl.find(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd);
                let o_curr_target = target_query.find(target => target.biz_tp_account_cd === account.biz_tp_account_cd)
                if(!o_result[`${account.biz_tp_account_cd}_sale`]){
                    o_result[`${account.biz_tp_account_cd}_sale`]={display_order : account.sort_order+1, account_nm : account.biz_tp_account_nm, account_cd : account.biz_tp_account_cd, type: "매출"}
                }
                o_result[`${account.biz_tp_account_cd}_sale`]['secured_value'] = (o_pl?.secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_value'] = (o_pl?.not_secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['forecast_value'] = (o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)
                o_result[`${account.biz_tp_account_cd}_sale`]['plan_ratio'] = ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)) - ((o_curr_target?.target_dt_sale ?? 0)*100000000)
                o_result[`${account.biz_tp_account_cd}_sale`]['yoy'] = ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)) - ((o_last_pl?.secured_sale ?? 0) + (o_last_pl?.not_secured_sale ?? 0))

                o_total[`sale`]['target'] += (o_curr_target?.target_dt_sale ?? 0)
            })
            
            o_total[`sale`]['plan_ratio'] = o_total[`sale`]['forecast_value'] - (o_total[`sale`]['target']*100000000)
            o_total[`sale`]['yoy'] = o_total[`sale`]['forecast_value'] - o_total[`sale`]['last_forecast_value']

            // 객체 데이터를 배열로 변경
            let a_result = Object.values(o_result)
            let a_total = Object.values(o_total);

            /**
            * display_order기준 오름차순으로 정렬
            */
            let a_sort_field = [
                { field: "display_order", order: "asc" },
            ];
            a_result = sort_array(a_result,a_sort_field)

            oResult.push(...a_total,...a_result)

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}