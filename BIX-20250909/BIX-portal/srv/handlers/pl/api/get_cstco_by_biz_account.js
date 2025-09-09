const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_cstco_by_biz_account', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            let a_result = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            /**
             * pl.wideview_view / wideview_account_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 조직 기준 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_view;
            const pl_account_view = db.entities('pl').wideview_account_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 view
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터
            const { year, month, org_id, account_cd, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month}} };
            }

            /**
             * org_id 파라미터값으로 조직정보 조회 및 버전 확인
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name','lv3_ccorg_cd','org_tp']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) return '조직 조회 실패';

            const org_level = orgInfo.org_level;
            const org_col_nm = org_level + '_ccorg_cd';
            const org_tp = orgInfo.org_tp;
            const lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;

            // 조직정보에 따라 조회 view 변경
            let pl_view = pl_org_view;
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view;
            }

            // 당월 누계 계산식
            const a_sum_sale = [], a_sum_margin = [];
            for (let i = 1; i <= Number(month); i++) {
                a_sum_sale.push(`sale_m${i}_amt`);
                a_sum_margin.push(`margin_m${i}_amt`);
            }
            const s_sum_sale = a_sum_sale.join("+");
            const s_sum_margin = a_sum_margin.join("+");

            /**
             * pl 조회 컬럼 - 연도, 고객코드, 고객명, 당월 누계 매출, 당월 누계 마진, 당월 누계 마진율
             * 조회 조건 - 연도, Account 코드, 고객코드존재유무, 데이터 타입
             */
            const pl_column = ['year', 'cstco_cd', 'cstco_nm',
                `sum(${s_sum_sale}) as sale`,
                `sum(${s_sum_margin}) as margin`,
                `case when sum(${s_sum_sale}) = 0 then 0 else sum(${s_sum_margin}) / sum(${s_sum_sale}) end as margin_rate`
            ];
            const pl_where = { cstco_cd: { '!=': null }, [org_col_nm]: orgInfo.org_ccorg_cd, 
                biz_tp_account_cd: account_cd, 'src_type': { 'not in': ['WO', 'D']}, and:{...date_where} };
            const pl_groupBy = ['year', 'cstco_cd', 'cstco_nm'];

            // DB 쿼리 실행 (병렬)
            const pl_data = await SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy);

            // 데이터가 없는 경우 빈배열 return 
            if(!pl_data.length){
                return [];
            }

            // 데이터를 연도별로 필터링
            const pl_curr_data = pl_data.filter(oData => oData.year === year);
            const pl_last_data = pl_data.filter(oData => oData.year === last_year);

            // 매출, 마진, 마진율 기준 상위 5개의 항목만 
            const a_sale_data = pl_curr_data.sort((oItem1, oItem2) => oItem2.sale - oItem1.sale).slice(0, 5);
            const a_margin_data = pl_curr_data.sort((oItem1, oItem2) => oItem2.margin - oItem1.margin).slice(0, 5);
            const a_margin_rate_data = pl_curr_data.sort((oItem1, oItem2) => oItem2.margin_rate - oItem1.margin_rate).slice(0, 5);

            // 전년 동기 붙이기
            a_sale_data.forEach(o_curr_data => {
                // 전년 동기 고객 데이터
                const o_last_data = pl_last_data.find(o_last_data => o_last_data.cstco_cd === o_curr_data.cstco_cd);
                a_result.push({
                    curr_value: o_curr_data?.sale ?? 0,
                    last_value: o_last_data?.sale ?? 0,
                    cstco_nm: o_curr_data.cstco_nm.length>0 ? o_curr_data.cstco_nm : `기타(${o_curr_data.cstco_cd})`, // 고객명이 있을 경우 고객명, 없을 경우 기타(고객코드)
                    type: "매출"
                });
            })

            a_margin_data.forEach(o_curr_data => {
                // 전년 동기 고객 데이터
                const o_last_data = pl_last_data.find(o_last_data => o_last_data.cstco_cd === o_curr_data.cstco_cd);
                a_result.push({
                    curr_value: o_curr_data?.margin ?? 0,
                    last_value: o_last_data?.margin ?? 0,
                    cstco_nm: o_curr_data.cstco_nm.length>0 ? o_curr_data.cstco_nm : `기타(${o_curr_data.cstco_cd})`, // 고객명이 있을 경우 고객명, 없을 경우 기타(고객코드)
                    type: "마진"
                });
            })

            a_margin_rate_data.forEach(o_curr_data => {
                // 전년 동기 고객 데이터
                const o_last_data = pl_last_data.find(o_last_data => o_last_data.cstco_cd === o_curr_data.cstco_cd);
                a_result.push({
                    curr_value: o_curr_data?.margin_rate ?? 0,
                    last_value: o_last_data?.margin_rate ?? 0,
                    cstco_nm: o_curr_data.cstco_nm.length>0 ? o_curr_data.cstco_nm : `기타(${o_curr_data.cstco_cd})`, // 고객명이 있을 경우 고객명, 없을 경우 기타(고객코드)
                    type: "마진율"
                });
            })

            return a_result;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}