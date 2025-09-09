const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_ai_total_rodr', async (req) => {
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
             * pl.wideview_org_view [실적]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터
            // type = dt or bau
            const { org_id, start_date, end_date, type } = req.data;
            
            // 전주 날짜 계산 (월이 바뀌는 경우 포함)
            const dt_last_start = new Date(start_date);
            dt_last_start.setDate(dt_last_start.getDate() - 7);

            const dt_last_end = new Date(end_date);
            dt_last_end.setDate(dt_last_end.getDate() - 7);

            const last_start_date = dt_last_start.toISOString().split("T")[0];
            const last_end_date = dt_last_end.toISOString().split("T")[0];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','org_name']).where({'org_id': org_id, 'org_tag' : 'C'});

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';

            /**
             * pl 조회 컬럼
             * 연간 수주금액, 사업기회 건수
             * 조회 조건 - Deal Stage코드, SFDC 일간/주간 데이터 배치여부
             */
            let pl_col_list = [`ifnull(sum(rodr_year_amt),0) as rodr_year_amt`,'count(biz_opp_no_sfdc) as rodr_cnt'];
            let pl_where_conditions = {deal_stage_cd:{'not in':['Contracted', 'Deal Lost', 'Deselected']}, deal_stage_chg_dt:{between:start_date, and:end_date}, weekly_yn:true}
            let pl_last_where_conditions = {deal_stage_cd:{'not in':['Contracted', 'Deal Lost', 'Deselected']}, deal_stage_chg_dt:{between:last_start_date, and:last_end_date}, weekly_yn:true}

            /**
             * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
             */
            let pl_where = org_level === 'lv1' ? pl_where_conditions : {...pl_where_conditions,[org_col_nm]: org_id}
            let pl_last_where = org_level === 'lv1' ? pl_last_where_conditions : {...pl_last_where_conditions,[org_col_nm]: org_id}

            // type파라미터에 따른 DT과제 코드 조건 추가
            if(type === 'dt'){
                pl_where = {...pl_where,'length(dgtr_task_cd)': { '>': 0, }}
                pl_last_where = {...pl_last_where,'length(dgtr_task_cd)': { '>': 0, }}
            }else{
                pl_where = {...pl_where,'ifnull(length(dgtr_task_cd),0)': 0}
                pl_last_where = {...pl_last_where,'ifnull(length(dgtr_task_cd),0)': 0}
            }
            
            // DB 쿼리 실행 (병렬)
            const [pl_data,pl_last_data]=await Promise.all([
                SELECT.from(pl_view).columns(pl_col_list).where(pl_where),
                SELECT.from(pl_view).columns(pl_col_list).where(pl_last_where)
            ])
            
            // 데이터가 없을 경우 빈배열 return
            if(!pl_data.length && !pl_last_data.length){
                return []
            }

            // 수주금액, 건수, 전주대비 금액, 건수
            let o_temp = {
                rodr_amt : (pl_data[0]?.rodr_year_amt ?? 0),
                rodr_cnt : (pl_data[0]?.rodr_cnt ?? 0),
                curr_last_rodr_amt : (pl_data[0]?.rodr_year_amt ?? 0) - (pl_last_data[0]?.rodr_year_amt ?? 0),
                curr_last_rodr_cnt : (pl_data[0]?.rodr_cnt ?? 0) - (pl_last_data[0]?.rodr_cnt ?? 0)
            }
            aRes.push(o_temp)
            return aRes;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}