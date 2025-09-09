const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_ai_forecast_deal_type_pl', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            // function 호출 리턴 객체
            const aRes = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            /**
             * pl.pipeline_view
             * 프로젝트 실적비용 집계 view
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * pl.sfdc_contract_view
             * SFDC 프로젝트 계약 조회 view
             */
            const sfdc_contract_view = db.entities('pl').sfdc_contract_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 view
             */
            const org_full_level = db.entities('common').org_full_level_view;

            /**
             * function 입력 파라미터
             * deal_stage_cd
             * lost = (Deal Lost, Deselected)
             * nego = (Negotiated)
             * contract = (Contracted)
             * new = (Lead)
             * qualified = (Qualified)
             */
            const { year, month, org_id, deal_stage_cd, org_tp, version_month } = req.data;
            let date_where = { 'year' : year, 'month' : version_month};
            if(month === '12'){
                date_where = {'year' : year, 'month' : { '>=' : version_month}};
            }
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name']).where({'org_id': org_id, 'org_tag' : req.data?.tag});

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';

            // Deal Stage코드가 Qualified (입찰예정사업)이 아닌 경우
            if(deal_stage_cd !== 'qualified'){
                // year, month파라미터에 해당하는 날짜의 첫날과 마지막날을 계산
                let s_first_day = new Date(year, month, 1).getDate().toString().padStart(2, '0'),
                    s_last_day = new Date(year, month, 0).getDate().toString().padStart(2, '0');
                let s_first_date = `${year}-${month}-${s_first_day}`
                let s_last_date = `${year}-${month}-${s_last_day}`

                /**
                 * pl 조회 
                 * Account 코드, Account 명, Deal Stage코드, 사업기회명, 사업기회 ID, 사업기회종료구분코드, 사업기회종료구분명, Deal Stage변경일, 연간 수주금액
                 * 조회 조건 - 연도, Deal Stage 변경일, Deal Stage 코드, SFDC 일간/주간 데이터 배치여부
                 */
                let pl_col_list = [
                    'biz_tp_account_cd',
                    'biz_tp_account_nm',
                    'deal_stage_cd',
                    'biz_opp_nm',
                    'biz_opp_no_sfdc',
                    'cls_rsn_tp_cd',
                    'cls_rsn_tp_nm',
                    'deal_stage_chg_dt',
                    `(ifnull(rodr_m1_amt,0) + ifnull(rodr_m2_amt,0) + ifnull(rodr_m3_amt,0) + 
                      ifnull(rodr_m4_amt,0) + ifnull(rodr_m5_amt,0) + ifnull(rodr_m6_amt,0) + 
                      ifnull(rodr_m7_amt,0) + ifnull(rodr_m8_amt,0) + ifnull(rodr_m9_amt,0) + 
                      ifnull(rodr_m10_amt,0) + ifnull(rodr_m11_amt,0) + ifnull(rodr_m12_amt,0))/100000000 as rodr_year_amt`
                ];
                let pl_groupBy = [
                    'biz_tp_account_cd',
                    'biz_tp_account_nm',
                    'deal_stage_cd',
                    'biz_opp_nm',
                    'biz_opp_no_sfdc',
                    'cls_rsn_tp_cd',
                    'cls_rsn_tp_nm',
                    'deal_stage_chg_dt',
                    `rodr_m1_amt`,
                    `rodr_m2_amt`,
                    `rodr_m3_amt`,
                    `rodr_m4_amt`,
                    `rodr_m5_amt`,
                    `rodr_m6_amt`,
                    `rodr_m7_amt`,
                    `rodr_m8_amt`,
                    `rodr_m9_amt`,
                    `rodr_m10_amt`,
                    `rodr_m11_amt`,
                    `rodr_m12_amt`
                ];
                
                let s_order_by = `rodr_year_amt desc`
                let pl_where_conditions = { deal_stage_chg_dt: { between: s_first_date, and: s_last_date }, weekly_yn: false, and:{...date_where}}
        
                // deal_stage_cd파라미터에 따른 deal_stage_cd 조건 추가
                if(deal_stage_cd === 'lost'){
                    pl_where_conditions = {...pl_where_conditions, deal_stage_cd:{in:['Deal Lost','Deselected']}};
                }else if(deal_stage_cd === 'new'){
                    pl_where_conditions = {...pl_where_conditions, deal_stage_cd:'Lead'};
                }else if(deal_stage_cd === 'nego'){
                    pl_where_conditions = {...pl_where_conditions, deal_stage_cd:'Negotiated'};
                }else if(deal_stage_cd === 'contract'){
                    pl_where_conditions = {...pl_where_conditions, deal_stage_cd:'Contracted'};
                }
                
                // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
                let pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
                
                // DB 쿼리 실행 (병렬)
                const [pl_data] = await Promise.all([
                    SELECT.from(pl_view).columns(pl_col_list).where(pl_where).orderBy(s_order_by).groupBy(...pl_groupBy)
                ])

                // 데이터가 없을 경우 빈배열 return
                if(!pl_data.length){
                    return []
                }

                // 수주금액 기준 상위 4개 데이터, 그 외는 기타 데이터로 건수와 수주금액합으로 정리
                let o_result = {}
                let o_etc = {biz_tp_account_nm:'기타',rodr_amt:0,rodr_cnt:0}
                pl_data.forEach((pl, i) => {
                    if (i < 4) {
                        o_result[`${pl.biz_opp_no_sfdc}`] = {
                            deal_stage_cd: pl.deal_stage_cd,
                            biz_opp_nm: pl.biz_opp_nm,
                            biz_tp_account_nm: pl.biz_tp_account_nm,
                            cls_rsn_tp_nm: pl.cls_rsn_tp_nm,
                            rodr_amt: pl?.rodr_year_amt??0
                        }
                    } else {
                        if(!o_etc['biz_opp_nm']){
                            o_etc['biz_opp_nm']=pl.biz_tp_account_nm
                            o_etc['cls_rsn_tp_nm']=''
                        }
                        o_etc['rodr_amt'] += pl?.rodr_year_amt??0
                        o_etc['rodr_cnt']++
                    }
                })

                // 수주금액기준으로 내림차순으로 정렬
                let a_result = Object.values(o_result).sort((a, b) => b["rodr_amt"] - a["rodr_amt"])

                // pl 데이터가 5개 이상인 경우 기타 데이터 추가
                if(pl_data.length > 4){
                    a_result.push(o_etc)
                }

                aRes.push(...a_result)
            }else{
                /**
                 * month 파라미터에 다음달의 날짜로 변경. 
                 * 12일 경우 다음년도 1월로 변경.
                 * 수정된 year, month의 시작일자, 마지막일자에 해당하는 날짜로 계산
                 */
                let s_year,s_month;
                if(month === '12'){
                    s_year = (Number(year)+1).toString()
                    s_month = '01'
                }else{
                    s_year = year
                    s_month = (Number(month)+1).toString().padStart(2,'0')
                }
                let s_first_day = new Date(s_year, s_month, 1).getDate().toString().padStart(2, '0'),
                    s_last_day = new Date(s_year, s_month, 0).getDate().toString().padStart(2, '0');
                let s_first_date = `${s_year}-${s_month}-${s_first_day}`
                let s_last_date = `${s_year}-${s_month}-${s_last_day}`

                /**
                 * pl 조회 
                 * Account 코드, Account 명, Deal Stage코드, 수주금액 ccorg 코드, 예상계약일자, 사업기회명, 사업기회 ID, Deal Stage변경일, 연간 수주금액
                 * 조회 조건 - 연도, 예상계약일자, Deal Stage 코드, SFDC 일간/주간 데이터 배치여부, 조직정보
                 */
                let pl_col_list = [
                    'biz_tp_account_cd',
                    'biz_tp_account_nm',
                    'deal_stage_cd',
                    'rodr_ccorg_cd',
                    'expected_contract_date',
                    'biz_opp_nm',
                    'biz_opp_no_sfdc',
                    'deal_stage_chg_dt',
                    `(ifnull(rodr_m1_amt,0) + ifnull(rodr_m2_amt,0) + ifnull(rodr_m3_amt,0) + 
                      ifnull(rodr_m4_amt,0) + ifnull(rodr_m5_amt,0) + ifnull(rodr_m6_amt,0) + 
                      ifnull(rodr_m7_amt,0) + ifnull(rodr_m8_amt,0) + ifnull(rodr_m9_amt,0) + 
                      ifnull(rodr_m10_amt,0) + ifnull(rodr_m11_amt,0) + ifnull(rodr_m12_amt,0))/100000000 as rodr_year_amt`
                ];
                
                let pl_where_conditions = { expected_contract_date: { between: s_first_date, and: s_last_date }, weekly_yn: false, [org_col_nm]: org_id, deal_stage_cd:'Qualified', and:{...date_where} }
                
                /**
                 * SFDC 프로젝트 계약 조회
                 * 사업기회 ID, 매출조직 ccorg 코드
                 * 조건 - 연도, 예상계약일자, Deal Stage 코드
                 */
                let sfdc_where_conditions = { expected_contract_date: { between: s_first_date, and: s_last_date }, deal_stage_cd:'Qualified', and:{...date_where} }
                let s_order_by = `rodr_year_amt desc`
                
                // DB 쿼리 실행 (병렬)
                const [pl_data, sfdc_contract_data, org_data] = await Promise.all([
                    SELECT.from(pl_view).columns(pl_col_list).where(pl_where_conditions).orderBy(s_order_by),
                    SELECT.from(sfdc_contract_view).columns(['biz_opp_no_sfdc','sale_ccorg_cd']).where(sfdc_where_conditions).groupBy('biz_opp_no_sfdc','sale_ccorg_cd'),
                    SELECT.from(org_full_level).columns(['org_ccorg_cd','org_name','div_name']).where({'org_tag' : req.data?.tag})
                ])

                // 데이터가 없을 경우 빈배열 return
                if(!pl_data.length){
                    return []
                }

                // 수주조직명, 매출조직명 추가.
                pl_data.forEach(pl => {
                    let a_sfdc_contract = sfdc_contract_data.filter(sfdc => sfdc.biz_opp_no_sfdc === pl.biz_opp_no_sfdc)
                    let s_delivery_div_name = org_data.find(org => org.org_ccorg_cd === pl.rodr_ccorg_cd).div_name
                    a_sfdc_contract.forEach(sfdc => {
                        let s_account_div_name = org_data.find(org => org.org_ccorg_cd === sfdc.sale_ccorg_cd).div_name
                        let o_temp = {
                            deal_stage_cd: pl.deal_stage_cd,
                            account_div_name:s_account_div_name,
                            delivery_div_name:s_delivery_div_name,
                            biz_opp_nm:pl.biz_opp_nm,
                            biz_tp_account_nm:pl.biz_tp_account_nm,
                            expected_contract_date:pl?.expected_contract_date ?? '',
                            rodr_amt:pl?.rodr_year_amt??0,
                        }
                        aRes.push(o_temp)
                    })
                })
                // 수주금액 기준 내림차순 정렬
                aRes.sort((a, b) => b["rodr_amt"] - a["rodr_amt"])
            }
            
            return aRes;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}