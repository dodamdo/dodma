const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_dt_org_oi', async (req) => {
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
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, org_tp } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            /**
             * +++++ TBD +++++
             * 권한 체크하여 사용자가 조회 가능한 조직인지 판별 후 코드 진행
             */

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','org_name']).where({ org_id: org_id, 'org_tag' : req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            let org_ccorg_cd = orgInfo.org_ccorg_cd;
            
            // 조직정보에 따른 조회 view 변경
            let pl_view = pl_org_view
            if(org_tp === 'account'){
                pl_view = pl_account_view
            }
            
            // month 파라미터 이후 월간 매출(미확보)
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = [];
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
            }
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ")

            /**
             * DT 매출 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보
             * 조건 - 연도, 데이터 타입
             */
            const dt_pl_col_list = [
                'year', 
                'org_tp',
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
            ];
            const dt_pl_where_conditions = {'src_type': { '!=':'WA'}, and: {...date_condition}};
            const dt_pl_groupBy_cols = ['year','org_tp'];

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let dt_pl_column = ['div','hdqt'].includes(org_level) ? [...dt_pl_col_list,'hdqt_ccorg_cd as ccorg_cd','hdqt_name as name'] : [...dt_pl_col_list,'div_ccorg_cd as ccorg_cd','div_name as name'];
            let dt_pl_where = org_col_nm === 'lv1_id' ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_col_nm]: org_id };
            let dt_pl_groupBy = ['div','hdqt'].includes(org_level) ? [...dt_pl_groupBy_cols,'hdqt_ccorg_cd','hdqt_name'] : [...dt_pl_groupBy_cols,'div_ccorg_cd','div_name'];
            
            let org_column = ['div','hdqt'].includes(org_level) ? ['hdqt_ccorg_cd as ccorg_cd','hdqt_name as name','org_order','org_id','lv3_ccorg_cd','lv3_id','lv3_name'] : ['div_ccorg_cd as ccorg_cd','div_name as name','org_order','org_id','lv3_ccorg_cd','lv3_id','lv3_name'];
            let org_where = ['div','hdqt'].includes(org_level) ? { 'hdqt_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'team_id':null, 'org_tag' : req.data?.tag } : { 'div_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'hdqt_id':null, 'team_id':null, 'org_tag' : req.data?.tag };
            
            // org_tp가 있고, 조직정보가 1,2,3레벨일 경우 조건 추가
            if(!!org_tp && org_level.includes('lv')){
                org_where = {...org_where, 'org_tp': org_tp}
            }

            // org_tp가 delivery이고, 조직정보가 1,2레벨일 경우 조건 추가
            // if(org_tp === 'delivery' && (['lv1','lv2'].includes(org_level))){
            //     dt_pl_where = {...dt_pl_where, 'org_tp': 'delivery'}
            // }
            
            const s_etc_column = dt_pl_col_list.join(', ')
            let s_etc_sql = `select ${s_etc_column} from pl_wideview_dt_view where ${org_col_nm}='${org_id}' and rodr_div_ccorg_cd in (select ccorg_cd from common_org_type where org_tp='delivery') and src_type <> 'WA'`
            // month에 따라서 year, month조건 변경
            if(month === '12'){
                s_etc_sql += ` and (year = '${last_year}' or (year = '${year}' and month >= '${s_version_month}'))`
            }else{
                s_etc_sql += ` and (year = '${last_year}' or (year = '${year}' and month = '${s_version_month}'))`
            }
            s_etc_sql += ' group by year, org_tp'

            // DB 쿼리 실행 (병렬)
            const [dt_pl_data,account_etc_data,target_query,org_data] = await Promise.all([
                SELECT.from(pl_view).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                cds.run(s_etc_sql),
                get_org_target(req,year,['B02'],'org'), // function의 핸들러를 통해서 필요한 목표값 불러옴 [ex) B02 = 'DT매출']
                SELECT.from(org_full_level).columns(org_column).where(org_where)
            ]);
            
            // dt 데이터가 없을 경우 빈배열 return 
            if(!dt_pl_data.length){
                return []
            }

            // org_id 파라미터 조직의 레벨과 org_tp 파라미터에 따라서 달라지는 기타데이터 filter조건을 위해 필료한 flag
            let b_delivery = org_tp === 'delivery' && (['lv1','lv2'].includes(org_level))

            // 데이터를 연도별로 filter
            const curr_pl = dt_pl_data.filter(o_pl => o_pl.year === year),
                  last_pl = dt_pl_data.filter(o_pl => o_pl.year === last_year);

            const curr_etc_pl = b_delivery ? curr_pl.filter(pl => !pl.ccorg_cd || pl.org_tp !== 'delivery') : curr_pl.filter(pl => !pl.ccorg_cd),
                  last_etc_pl = b_delivery ? last_pl.filter(pl => !pl.ccorg_cd || pl.org_tp !== 'delivery') : last_pl.filter(pl => !pl.ccorg_cd);
            
            if(['lv1','lv2'].includes(org_level) && org_tp === 'account'){
                const curr_account_etc_pl = account_etc_data.find(etc => etc.YEAR === year),
                      last_account_etc_pl = account_etc_data.find(etc => etc.YEAR === last_year)
                     
                let a_account_etc_col_keys = Object.keys(curr_account_etc_pl)

                let o_curr_temp = {}
                let o_last_temp = {}
                a_account_etc_col_keys.forEach(key => {
                    o_curr_temp[`${key.toLowerCase()}`] = key === 'YEAR' ? curr_account_etc_pl?.[`${key}`]?? year : Number(curr_account_etc_pl?.[`${key}`]??0)
                    o_last_temp[`${key.toLowerCase()}`] = key === 'YEAR' ? last_account_etc_pl?.[`${key}`]?? last_year : Number(last_account_etc_pl?.[`${key}`]??0)
                })
                curr_pl.push(o_curr_temp)
                curr_etc_pl.push(o_curr_temp)
                last_pl.push(o_last_temp)
                last_etc_pl.push(o_last_temp)
            }

            // org_id 파라미터의 목표값
            let o_total_target = target_query.find(target => target.org_ccorg_cd === org_ccorg_cd)

            // 조직정보에 따른 합계 명칭 변경
            let s_total = ['lv1','lv2'].includes(org_level) ? org_tp === 'account' ? 'Biz 합계' : 'Service 합계' : '합계';
            
            // 합계 데이터
            let o_total = {'sale':{"display_order": '0', "type": "매출", "org_name" : s_total, "org_id":'total','target':o_total_target.target_dt_sale}}
            
            // 매출
            o_total[`sale`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_total[`sale`]['last_forecast_value'] = last_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_total[`sale`]['plan_ratio'] = o_total[`sale`]['forecast_value'] - (o_total[`sale`]['target']*100000000)
            o_total[`sale`]['yoy'] = o_total[`sale`]['forecast_value'] - o_total[`sale`]['last_forecast_value']

            // 기타 데이터
            let o_etc = {'sale':{"display_order": '0', "type": "매출", "org_name" : '기타', "org_id":'etc','target':0}}
            
            // 매출
            o_etc[`sale`]['secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_etc[`sale`]['not_secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_etc[`sale`]['forecast_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_etc[`sale`]['last_forecast_value'] = last_etc_pl.reduce((iSum, oData) => iSum += oData.secured_sale+oData.not_secured_sale, 0)
            o_etc[`sale`]['plan_ratio'] = o_etc[`sale`]['forecast_value']
            o_etc[`sale`]['yoy'] = o_etc[`sale`]['forecast_value'] - o_etc[`sale`]['last_forecast_value']
            
            // 데이터를 조직별로 정리
            let o_result = {};
            org_data.forEach(org => {
                let o_pl = curr_pl.find(pl => pl.ccorg_cd === org.ccorg_cd);
                let o_last_pl = last_pl.find(pl => pl.ccorg_cd === org.ccorg_cd);
                // org의 목표값
                let o_target = target_query.find(target => target.org_ccorg_cd === org.ccorg_cd)
                // 조직정보가 1,2 레벨이고, org의 3레벨이 Ackerton Partners인 데이터
                if(['lv1','lv2'].includes(org_level) && org.lv3_ccorg_cd === '610000'){
                    if(!o_result[`${org.lv3_ccorg_cd}_sale`]){
                        o_result[`${org.lv3_ccorg_cd}_sale`] = {
                            "display_order": org.org_order,
                            "type": "매출",
                            "org_name" : org.lv3_name,
                            "org_id":org.lv3_id,
                            "secured_value":0,
                            "not_secured_value":0,
                            "forecast_value":0,
                            "plan_ratio":0,
                            "yoy":0,
                        }
                    }
                    
                    // 매출
                    o_result[`${org.lv3_ccorg_cd}_sale`]['secured_value'] += (o_pl?.secured_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['not_secured_value'] += (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['forecast_value'] += (o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['plan_ratio'] += ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)) - ((o_target?.target_dt_sale ?? 0)*100000000)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['yoy'] += ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0))-((o_last_pl?.secured_sale ?? 0) + (o_last_pl?.not_secured_sale ?? 0))
                }else{
                    if(!o_result[`${org.ccorg_cd}_sale`]){
                        o_result[`${org.ccorg_cd}_sale`] = {
                            "display_order": org.org_order,
                            "type": "매출",
                            "org_name" : org.name,
                            "org_id":org.org_id
                        }
                    }

                    // 매출
                    o_result[`${org.ccorg_cd}_sale`]['secured_value'] = (o_pl?.secured_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['not_secured_value'] = (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['forecast_value'] = (o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['plan_ratio'] = ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0)) - ((o_target?.target_dt_sale ?? 0)*100000000)
                    o_result[`${org.ccorg_cd}_sale`]['yoy'] = ((o_pl?.secured_sale ?? 0) + (o_pl?.not_secured_sale ?? 0))-((o_last_pl?.secured_sale ?? 0) + (o_last_pl?.not_secured_sale ?? 0))
                }
            })
            
            // 조직정보의 레벨이 본부가 아닌 경우 합계데이터 추가
            if(org_level !== 'hdqt'){
                oResult.push(o_total[`sale`])
            }

            // 객체 데이터를 배열로 변경
            let a_result = Object.values(o_result);

            /**
            * display_order기준 오름차순으로 정렬
            */
            let aSortFields = [
                { field: "display_order", order: "asc" }
            ];
            a_result = sort_array(a_result,aSortFields)

            oResult.push(...a_result)

            // 조직정보의 레벨이 본부가 아닌 경우 기타데이터 추가
            if(curr_etc_pl.length > 0 || last_etc_pl.length>0){
                oResult.push(o_etc['sale'])
            }
            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}