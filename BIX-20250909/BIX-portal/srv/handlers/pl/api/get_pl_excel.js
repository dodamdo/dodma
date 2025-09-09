const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_pl_excel', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            // await check_user_auth(req);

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
            const pl_view = db.entities('pl').wideview_view;
            /**
             * pl.pipeline_view
             */
            const pl_pipeline_view = db.entities('pl').pipeline_view;
            /**
             * sga.entire_excel_export_view [sg&a 항목전체]
             */
            const sga_view = db.entities('sga').entire_excel_export_view;
            /**
             * common.code_header [코드 헤더 테이블]
             */
            const code_header = db.entities('common').code_header
            /**
             * common.dt_task_view [DT과제]
             */
            const dt_task = db.entities('common').dt_task_view
            /**
             * sc.pl_wideview_view / wideview_view
             * 자회사 데이터 view
             */
            const sc_pl_view = db.entities('sc').pl_wideview_view
            

            // =================================================================================

            // function 입력 파라미터
            const {year,month} = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}
            
            // 엑셀 시트에 추가되는 현재시간 계산
            let o_date = new Date()
            let korea_date = new Date(o_date.getTime() + 9*60*60*1000)

            let s_year = korea_date.getFullYear().toString()
            let s_month = (korea_date.getMonth()+1).toString().padStart(2,'0')
            let s_date = korea_date.getDate().toString().padStart(2,'0')
            let s_hour = korea_date.getHours().toString().padStart(2,'0')
            let s_minute = korea_date.getMinutes().toString().padStart(2,'0')
            let s_second = korea_date.getSeconds().toString().padStart(2,'0')

            let s_now_time = s_year + s_month + s_date + s_hour + s_minute + s_second
            
            // wideview 조회 컬럼
            let pl_column = [
                `'본사' as company`,
                `case when src_type = 'D' then '미확보' else '확보' end as actual_yn`,
                'year',
                'month',
                'biz_opp_no',
                'prj_no',
                'seq',
                `case when src_type = 'E' then 'ERP' when src_type = 'P' then 'Platform' when src_type = 'WO' then 'Working Group' when src_type = 'WA' then 'OS' else 'SFDC' end as src_type`,
                'prj_nm',
                'expected_contract_date',
                'prj_prfm_str_dt',
                'prj_prfm_end_dt',
                'cstco_nm',
                'cstco_cd',
                'biz_tp_account_nm',
                'biz_tp_account_cd',
                'rodr_div_name',
                'rodr_ccorg_cd',
                'sale_ccorg_cd',
                'rodr_div_ccorg_cd',
                'rodr_hdqt_name',
                'rodr_hdqt_ccorg_cd',
                'rodr_team_name',
                'rodr_team_ccorg_cd',
                'div_name',
                'div_ccorg_cd',
                'hdqt_name',
                'hdqt_ccorg_cd',
                'team_name',
                'team_ccorg_cd',
                'crov_div_yn',
                'deal_stage_cd',
                'ovse_biz_yn',
                'relsco_yn',
                'cnvg_biz_yn',
                'quote_target_no',
                'quote_issue_no',
                'prj_tp_cd',
                'si_os_div_cd',
                'itsm_div_yn',
                'tech_nm',
                'brand_nm',
                'dgtr_task_cd',
                'bd_n1_cd',
                'bd_n2_cd',
                'bd_n3_cd',
                'bd_n4_cd',
                'bd_n5_cd',
                'bd_n6_cd',
                'sale_year_amt',
                'margin_year_amt',
                'prj_prfm_year_amt',
                // 'dt_tp',
                // 'biz_opp_no_sfdc',
                'biz_opp_nm',
                // 'deal_stage_chg_dt',
                // 'cls_rsn_tp_cd',
                // 'cls_rsn_tp_nm',
                // 'rodr_ccorg_cd',
                // 'sale_ccorg_cd',
                // '(case when ifnull(sale_year_amt,0) <> 0 then ifnull(margin_year_amt,0)/sale_year_amt else 0 end)*100 as margin_rate',
                // 'rodr_year_amt',
                // 'sfdc_sale_year_amt',
                // 'sfdc_margin_year_amt',
            ]
            let sc_pl_column = [
                `'자회사' as company`,
                `case when src_type = 'D' then '미확보' else '확보' end as actual_yn`,
                'year',
                'month',
                'prj_no',
                'seq',
                `case when src_type = 'E' then 'ERP' when src_type = 'P' then 'Platform' when src_type = 'WO' then 'Working Group' when src_type = 'WA' then 'OS' else 'SFDC' end as src_type`,
            ]

            let sga_column = [
                `company`,
                `actual_yn`,
                'year',
                'month',
                'ccorg_cd',
                'div_name as sga_div_name',
                'div_ccorg_cd as sga_div_ccorg_cd',
                'hdqt_name as sga_hdqt_name',
                'hdqt_ccorg_cd as sga_hdqt_ccorg_cd',
                'team_name as sga_team_name',
                'team_ccorg_cd as sga_team_ccorg_cd',
                'gl_account',
                'gl_name',
                'comm_name',
                'commitment_item'
            ]

            // pipeline 조회 컬럼
            let pipeline_column = [
                'year',
                'month',
                'rodr_ccorg_cd',
                'team_ccorg_cd',
                'team_name',
                'div_ccorg_cd',
                'div_name',
                'hdqt_ccorg_cd',
                'hdqt_name',
                'biz_opp_no_sfdc',
                'biz_opp_no',
                'biz_opp_nm',
                'deal_stage_cd',
                'deal_stage_chg_dt',
                'biz_tp_account_nm',
                'biz_tp_account_cd',
                'dgtr_task_cd',
                'dgtr_task_nm',
                'expected_contract_date',
                // 'cls_rsn_tp_cd',
                // 'cls_rsn_tp_nm',
                'cstco_cd',
                'cstco_nm',
                'case when ifnull(sale_year_amt,0) <> 0 then ifnull(margin_year_amt,0)/sale_year_amt else 0 end as margin_rate',
                'rodr_year_amt',
                'sale_year_amt',
                'margin_year_amt',
            ]
            let a_q_sale = []
            let a_q_margin = []
            let a_q_prj = []
            let a_q_m = []
            let a_h_m = []
            let a_y_m = []
            let a_sc_y_sale = []
            let a_sc_y_margin = []
            let a_sc_y_prj = []

            // 1-12월 데이터 컬럼 추가
            for(let i = 1; i<=12; i++ ){
                pl_column.push(`sale_m${i}_amt`)
                pl_column.push(`prj_prfm_m${i}_amt`)
                pl_column.push(`margin_m${i}_amt`)
                sc_pl_column.push(`sale_m${i}_amt`)
                sc_pl_column.push(`prj_prfm_m${i}_amt`)
                sc_pl_column.push(`margin_m${i}_amt`)
                sga_column.push(`m${i}_amt`)

                pipeline_column.push(`sale_m${i}_amt`)
                pipeline_column.push(`rodr_m${i}_amt`)
                pipeline_column.push(`margin_m${i}_amt`)

                a_q_m.push(`m${i}_amt`)
                a_h_m.push(`m${i}_amt`)
                a_y_m.push(`m${i}_amt`)

                a_q_sale.push(`sale_m${i}_amt`)
                a_q_prj.push(`prj_prfm_m${i}_amt`)
                a_q_margin.push(`margin_m${i}_amt`)

                a_sc_y_sale.push(`sale_m${i}_amt`)
                a_sc_y_prj.push(`prj_prfm_m${i}_amt`)
                a_sc_y_margin.push(`margin_m${i}_amt`)
                
                if(i%3 === 0){
                    pl_column.push(`${a_q_sale.join('+')} as sale_q${i/3}_amt`)
                    pl_column.push(`${a_q_prj.join('+')} as prj_prfm_q${i/3}_amt`)
                    pl_column.push(`${a_q_margin.join('+')} as margin_q${i/3}_amt`)

                    sc_pl_column.push(`${a_q_sale.join('+')} as sale_q${i/3}_amt`)
                    sc_pl_column.push(`${a_q_prj.join('+')} as prj_prfm_q${i/3}_amt`)
                    sc_pl_column.push(`${a_q_margin.join('+')} as margin_q${i/3}_amt`)

                    sga_column.push(`${a_q_m.join('+')} as q${i/3}_amt`)

                    a_q_sale = []
                    a_q_prj = []
                    a_q_margin = []
                    a_q_m = []
                }
                if(i%6 === 0){
                    sga_column.push(`${a_h_m.join('+')} as h${i/6}_amt`)

                    a_h_m = []
                }
            }
            sga_column.push(`${a_y_m.join('+')} as year_amt`)

            sc_pl_column.push(`${a_sc_y_sale.join('+')} as sale_year_amt`)
            sc_pl_column.push(`${a_sc_y_prj.join('+')} as prj_prfm_year_amt`)
            sc_pl_column.push(`${a_sc_y_margin.join('+')} as margin_year_amt`)

            const pipeline_where = {'weekly_yn' : false };
            
            // DB 쿼리 실행 (병렬)
            const [pl_data, sc_pl_data, sga_data, pipeline_data, code_data, dt_task_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where({...date_condition}).orderBy('org_order'),
                SELECT.from(sc_pl_view).columns(sc_pl_column).where({...date_condition}),
                SELECT.from(sga_view).columns(sga_column).where({...date_condition}),
                SELECT.from(pl_pipeline_view).columns(pipeline_column).where(pipeline_where).where({...date_condition}).orderBy('org_order'),
                SELECT.from(code_header).where({ category:'project_type'}).columns(header => { header.items(item => { item.value, item.name }) }),
                SELECT.from(dt_task).columns(['dgtr_task_cd', 'dgtr_task_nm']).where({'tag' : 'C'}) //req.data?.tag
            ]);

            const a_project_type = code_data[0].items;
            
            // PL 데이터에 DT과제명, 프로젝트 타입명 추가
            pl_data.forEach(pl => {
                let o_prj_tp = a_project_type.find(prj => prj.value === pl.prj_tp_cd)
                let o_dt_task = dt_task_data.find(task => task.dgtr_task_cd === pl.dgtr_task_cd)
                
                pl['prj_tp_nm'] = o_prj_tp?.name??''
                pl['dgtr_task_nm'] = o_dt_task?.dgtr_task_nm??''
            })
            let a_pl_key = Object.keys(pl_data[0])
            let a_sga_key = Object.keys(sga_data[0])
            let a_pipeline_key = Object.keys(pipeline_data[0])
            
            // 데이터가 없을 경우 return 데이터
            let o_pl = {}
            let o_sga = {}
            let o_pipeline = {}

            a_pl_key.forEach(key => {
                if(key.includes('_amt')){
                    o_pl[`${key}`] = 0
                }else if(key.includes('_yn')){
                    o_pl[`${key}`] = false
                }else{
                    o_pl[`${key}`] = ''
                }
            })
            
            a_sga_key.forEach(key => {
                if(key.includes('_amt')){
                    o_sga[`${key}`] = 0
                }else if(key.includes('_yn')){
                    o_sga[`${key}`] = false
                }else{
                    o_sga[`${key}`] = ''
                }
            })

            a_pipeline_key.forEach(key => {
                if(key.includes('_amt')){
                    o_pipeline[`${key}`] = 0
                }else if(key.includes('_yn')){
                    o_pipeline[`${key}`] = false
                }else{
                    o_pipeline[`${key}`] = ''
                }
            })


            let o_temp = {}

            // 데이터 유무에 따른 return 데이터 선택
            o_temp[`PL_${s_now_time}`] = (pl_data.length > 0 || sc_pl_data.length > 0) ? [...pl_data,...sc_pl_data] : o_pl
            o_temp[`SGA_${s_now_time}`] = sga_data.length > 0 ? sga_data : o_sga
            o_temp[`Pipeline_${s_now_time}`] = pipeline_data.length > 0 ? pipeline_data : o_pipeline

            oResult.push(o_temp)

            // 데이터 반환
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};