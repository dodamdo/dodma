const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_chart', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            
            // year, month 파라미터가 없을 경우 start_date파라미터 기준으로 year, month 데이터 생성
            req.data.year = new Date(req.data.start_date).getFullYear().toString()
            req.data.month = (new Date(req.data.start_date).getMonth()+1).toString().padStart(2,'0')

            await check_ver_by_date(req);
            await check_user_auth(req);

            // function 호출 리턴 객체
            const aRes = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            /**
             * pl.pipeline_view [매출 장판지]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터 date_type = monthly(월기준), weekly(주기준)
            const { start_date, end_date, date_type, org_id } = req.data;
            const s_version = req.data.ver
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name']).where({'org_id': org_id, 'org_tag' : 'C'});

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            
            
            // 신규(Lead), 확보(Contracted), 실주(Deal Lost), 포기(Deselected)에 해당하는 Deal Stage 코드
            let a_deal_stage_cd = ['Deal Lost','Deselected','Contracted','Lead']
            
            // date_type 파라미터에 따른 전달/전주를 계산하는 날짜 로직
            let s_last_start_date,s_last_end_date;
            if(date_type === 'monthly'){
                let i_year = new Date(start_date).getFullYear();
                let i_month = new Date(start_date).getMonth() - 1;
                
                let s_first_day = new Date(i_year, i_month, 1).getDate().toString().padStart(2, '0'),
                    s_last_day = new Date(i_year, i_month + 1, 0).getDate().toString().padStart(2, '0'); 

                s_last_start_date = new Date(i_year,i_month,s_first_day).toISOString().split('T')[0]
                s_last_end_date = new Date(i_year,i_month,s_last_day).toISOString().split('T')[0]
            }else if(date_type === 'weekly'){
                let i_first_day = (new Date(start_date).getDate()-7),
                i_last_day = (new Date(end_date).getDate()-7);
                
                s_last_start_date = new Date(new Date(start_date).setDate(i_first_day)).toISOString().split('T')[0]
                s_last_end_date = new Date(new Date(end_date).setDate(i_last_day)).toISOString().split('T')[0]
            }

            // 전체 수주합계금액 계산
            let a_rodr = [];
            for(let i = 1; i<=12; i++){
                a_rodr.push(`rodr_m${i}_amt`)
            }
            
            /**
             * pl 조회 컬럼
             * Deal Stage 코드, 사업기회 ID, 연간 수주합계
             * 조회 조건 - Deal Stage 코드, Deal Stage 변경일, SFDC 월간, 주간 배치 데이터 여부
             */
            let pl_columns = ['deal_stage_cd','biz_opp_no_sfdc',`ifnull(sum(${a_rodr.join('+')}),0) as rodr_amt`];
            let last_pl_columns = ['deal_stage_cd','biz_opp_no_sfdc',`ifnull(sum(${a_rodr.join('+')}),0) as rodr_amt`];
            let pl_groupBy = ['deal_stage_cd','biz_opp_no_sfdc'];
            
            let pl_where_conditions = { deal_stage_cd: {in: a_deal_stage_cd}, deal_stage_chg_dt: { between: start_date, and: end_date }, weekly_yn: date_type === 'weekly', ver : s_version}
            let last_pl_where_conditions = { deal_stage_cd: {in: a_deal_stage_cd}, deal_stage_chg_dt: { between: s_last_start_date, and: s_last_end_date }, weekly_yn: date_type === 'weekly', ver : s_version}
            
            /**
             * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
             */
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let last_pl_where = org_level === 'lv1' ? last_pl_where_conditions : { ...last_pl_where_conditions, [org_col_nm]: org_id };
            
            // DB 쿼리 실행 (병렬)
            const [pl_data,last_pl_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_columns).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(pl_view).columns(last_pl_columns).where(last_pl_where).groupBy(...pl_groupBy)
            ])

            // Deal Stage 코드 별로 수주금액, 건수, 전월대비 정리
            let o_result = {}
            a_deal_stage_cd.forEach(deal => {
                let o_pl = pl_data.filter(pl => pl.deal_stage_cd === deal)
                let o_last_pl = last_pl_data.filter(pl => pl.deal_stage_cd === deal)

                let i_curr_rodr = o_pl.reduce((sum,pl) => sum += pl.rodr_amt,0),
                    i_last_rodr = o_last_pl.reduce((sum,pl) => sum += pl.rodr_amt,0),
                    i_curr_cnt = o_pl.length,
                    i_last_cnt = o_last_pl.length


                o_result[`${deal}`] = {
                    deal_stage_cd : deal,
                    curr_rodr_amt : i_curr_rodr,
                    last_rodr_amt : i_last_rodr,
                    rodr_amt_rate : (i_last_rodr) === 0 ? 0 : ((i_curr_rodr) - (i_last_rodr))/i_last_rodr * 100,
                    curr_rodr_cnt : i_curr_cnt,
                    last_rodr_cnt : i_last_cnt,
                    rodr_cnt_rate : (i_last_cnt) === 0 ? 0 : ((i_curr_cnt) - (i_last_cnt))/i_last_cnt * 100

                }
            })

            aRes.push(o_result)

            return aRes;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}