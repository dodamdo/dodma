const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_chart_detail', async (req) => {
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
            let aRes = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');
            
            /**
             * pl.pipeline_view [매출 장판지]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * pl.if_sfdc
             * SFDC I/F 테이블
             */
            const if_sfdc = db.entities('pl').if_sfdc;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 view
             */
            const org_full_level = db.entities('common').org_full_level_view;

            /**
             * function 입력 파라미터
             * deal_stage_cd (신규 = Lead, 확보 = Contracted, 실주 = DealLost, 포기 = Deselected)
             */
            const { start_date, end_date, org_id, deal_stage_cd, date_type } = req.data;
            let s_deal_stage_cd = deal_stage_cd
            const year = new Date(start_date).getFullYear()
            const month = new Date(start_date).getMonth() + 1
            const s_version = req.data.ver

            // deal_stage_cd 가 'DealLost' 일 경우 'Deal Lost'로 변경 (oData v4를 사용할때 ' ' 사용못함)
            if(deal_stage_cd === 'DealLost') s_deal_stage_cd = 'Deal Lost'

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name']).where({'org_id': org_id, 'org_tag' : 'C'});

            if (!orgInfo) return '조직 조회 실패';
            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';

            // 전체 수주금액, 매출금액 계산
            let a_rodr = []
            let a_sale = []
            for(let i = 1; i<13; i++){
                a_rodr.push(`rodr_m${i}_amt`)
                a_sale.push(`sale_m${i}_amt`)
            }

            /**
             * 월간 chart 조회 컬럼
             * year 파라미터의 연도의 예상계약일이 1-12월에 해당하는 각 월별 수주금액, 수주건수, 
             * 조회 조건 - Deal Stage 코드, 주간 배치 데이터 여부
             */
            let chart_columns = [];
            let chart_where_conditions = {deal_stage_cd : s_deal_stage_cd, weekly_yn: false, ver : s_version}
            
            for(let i = 1; i < 13; i++){
                let s_chart_last_date = new Date(year,i,0).getDate().toString().padStart(2,'0');
                let s_month = i.toString().padStart(2,'0')
                chart_columns.push(`ifnull(sum(case when expected_contract_date between '${year}-${s_month}-01' and '${year}-${s_month}-${s_chart_last_date}' then ${a_rodr.join('+')} else 0 end),0) as m${i}_rodr_amt`);
                chart_columns.push(`sum(case when expected_contract_date between '${year}-${s_month}-01' and '${year}-${s_month}-${s_chart_last_date}' then 1 else 0 end) as m${i}_rodr_cnt`);
            }

            /**
             * 테이블 조회 컬럼
             * 버전, 사업기회 ID, 사업기회 번호, 사업기회 명, 고객코드, 고객명, 수주금액, 수주조직 ccorg_cd, 사업기회종료구분코드, 사업기회종료구분명
             * 조건 - Deal Stage 코드, 주간 배치 데이터 여부, Deal Stage변경일
             */
            let table_columns = ['ver','biz_opp_no_sfdc', 'biz_opp_no','biz_opp_nm','cstco_cd','cstco_nm', `ifnull(sum(${a_rodr.join('+')}),0) as prj_amt`, 'expected_contract_date', 'rodr_ccorg_cd','cls_rsn_tp_cd','cls_rsn_tp_nm'];
            let table_where_conditions = {deal_stage_cd : s_deal_stage_cd, deal_stage_chg_dt: { between: `${start_date}`, and: `${end_date}` }, weekly_yn: date_type === 'weekly', ver : s_version};
            let table_groupBy = ['ver','biz_opp_no_sfdc', 'biz_opp_no','biz_opp_nm','cstco_cd','cstco_nm', 'expected_contract_date', 'rodr_ccorg_cd','cls_rsn_tp_cd','cls_rsn_tp_nm'];
           
            /**
             * SFDC I/F 테이블 조회 컬럼
             * 버전, 사업기회 ID, 사업기회 번호, 매출조직 ccorg_cd, 매출금액, 매출액 비중, 프로젝트번호
             * 조건 - Deal Stage 코드, Deal Stage변경일
             */
            let sfdc_columns = ['ver','biz_opp_no_sfdc','biz_opp_no','sale_ccorg_cd',`ifnull(sum(${a_sale.join('+')}),0) as prj_amt`,'sales_ratio','prj_no'];
            let sfdc_where = { deal_stage_chg_dt: { between: `${start_date}`, and: `${end_date}`}, deal_stage_cd: s_deal_stage_cd, ver : s_version }
            
            /**
             * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
             */
            let chart_where = org_level === 'lv1' ? chart_where_conditions : { ...chart_where_conditions, [org_col_nm]: org_id };
            let table_where = org_level === 'lv1' ? table_where_conditions : { ...table_where_conditions, [org_col_nm]: org_id };
            
            // DB 쿼리 실행 (병렬)
            const [chart_data,table_data,org_data,sfdc_contract_data] = await Promise.all([
                SELECT.from(pl_view).columns(chart_columns).where(chart_where),
                SELECT.from(pl_view).columns(table_columns).where(table_where).groupBy(...table_groupBy),
                SELECT.from(org_full_level).columns(['org_ccorg_cd','org_name','div_name']).where({'org_tag' : req.data?.tag}),
                SELECT.from(if_sfdc).columns(sfdc_columns).where(sfdc_where).groupBy('ver','biz_opp_no_sfdc','biz_opp_no','sale_ccorg_cd','sales_ratio','prj_no'),
            ])
            
            let o_result = {chart:[],table:[]}   
            // 월간 차트 데이터정리 (규모, 건수, 누적 규모/건수, 전월대비 규모/건수)
            for(let i = 1; i < 13; i++){
                let o_temp;
                if(i === 1 ){
                    o_temp = {
                        month : i,
                        rodr : chart_data[0]?.[`m${i}_rodr_amt`] ?? 0,
                        count : chart_data[0]?.[`m${i}_rodr_cnt`] ?? 0,
                        rodr_rate : 0,
                        count_rate : 0,
                        rodr_sum : chart_data[0]?.[`m${i}_rodr_amt`] ?? 0,
                        cnt_sum : chart_data[0]?.[`m${i}_rodr_cnt`] ?? 0,
                        status_flag : 'actual' 
                    }
                }else{
                    // 전월 데이터
                    let o_last_data = o_result.chart.find(data => data.month === (i - 1))
                    o_temp = {
                        month : i,
                        rodr : chart_data[0]?.[`m${i}_rodr_amt`] ?? 0,
                        count : chart_data[0]?.[`m${i}_rodr_cnt`] ?? 0,
                        rodr_rate : (chart_data[0]?.[`m${i}_rodr_amt`] ?? 0) - o_last_data.rodr,
                        count_rate : (chart_data[0]?.[`m${i}_rodr_cnt`] ?? 0) - o_last_data.count,
                        rodr_sum : o_last_data.rodr_sum + (chart_data[0]?.[`m${i}_rodr_amt`] ?? 0),
                        cnt_sum : o_last_data.cnt_sum + (chart_data[0]?.[`m${i}_rodr_cnt`] ?? 0),
                        status_flag : Number(month) < i ? 'plan' : 'actual'  // month 파라미터 이하 월일 경우 actual, 이후는 plan
                    }
                }
                o_result.chart.push(o_temp)
            }
            // 10개씩 묶어서 보내기 위한 변수
            let a_temp = []

            // 테이블 데이터 10개씩 묶어서 정리, 수주조직명 추가
            table_data.forEach((data,idx) => {
                let o_rodr_org = org_data.find(org => org.org_ccorg_cd === data.rodr_ccorg_cd)
                data['rodr_org_name'] = o_rodr_org?.org_name ?? ''

                // Deal Stage코드가 Contracted(확보)일 경우
                if(deal_stage_cd === 'Contracted'){
                    let a_sale_org_temp = []
                    // 사업기회번호, 사업기회ID, 버전과 같은 SFDC I/F 테이블 데이터 filter
                    let a_sfdc = sfdc_contract_data.filter(sfdc => (sfdc.biz_opp_no_sfdc === data.biz_opp_no_sfdc && sfdc.biz_opp_no === data.biz_opp_no) && sfdc.ver === data.ver)
                    // 매출조직 ccorg_cd로만 이루어져있는 배열
                    let a_org = [...new Set(a_sfdc.map(org => org.sale_ccorg_cd))]

                    // 매출조직 ccorg_cd가 있을 경우 매출조직별 상세구성 추가
                    if(a_org.length>1){
                        a_org.forEach(org => {
                            let a_sfdc_org = a_sfdc.filter(sfdc => sfdc.sale_ccorg_cd === org)
                            let o_sale_org = org_data.find(o_org => o_org.org_ccorg_cd === org)
                            let i_ratio = a_sfdc_org.reduce((sum,o_sfdc) => sum += Number(o_sfdc.sales_ratio),0)
                            let i_prj_amt = a_sfdc_org.reduce((sum,o_sfdc) => sum += o_sfdc.prj_amt,0)
                            a_sale_org_temp.push({sale_org_name:(o_sale_org?.org_name ?? ''), sales_ratio: i_ratio, prj_amt: i_prj_amt})
                        })
                        
                        // 매출조직별 상세 구성 매출금액 별 내림차순 정렬
                        a_sale_org_temp = a_sale_org_temp.sort((a, b) => b["prj_amt"] - a["prj_amt"]);
                        // 매출조직이 2개 이상일 경우 매출금액이 높은 매출조직명 외 n개로 수정
                        data['sale_org_name'] = a_sale_org_temp.length > 1 ? `${a_sale_org_temp[0].sale_org_name} 외 ${a_sale_org_temp.length -1}개` : a_sale_org_temp[0].sale_org_name
                    }

                    // 매출조직별 상세구성 추가
                    data['org'] = a_sale_org_temp
                }

                a_temp.push(data)
                
                // 10개 단위 이거나 마지막 데이터일 경우 o_result.table에 추가, a_temp 초기화
                if((idx+1)%10 === 0 || idx === table_data.length -1){
                    o_result.table.push(a_temp)
                    a_temp = []
                }
            })

            aRes = o_result

            return aRes;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}