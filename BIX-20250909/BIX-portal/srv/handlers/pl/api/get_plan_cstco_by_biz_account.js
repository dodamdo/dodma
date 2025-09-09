const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_plan_cstco_by_biz_account', async (req) => {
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
             * wideview_view/pl.wideview_account_view [실적]
             */
            const pl_org_view = db.entities('pl').wideview_view;
            const pl_account_view = db.entities('pl').wideview_account_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터
            const { year, month, org_id, account_cd } = req.data;
            const s_version_month = req.data.version_month
            const date_condition = month === '12' ? {'year': year, and: {month: {'>=':s_version_month}}} : {'year': year, 'month':s_version_month}

            /**
             * org_id 파라미터값으로 조직정보 조회 및 버전 확인
             */
            const [orgInfo] = await Promise.all([
                SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name','lv3_ccorg_cd','org_tp']).where({'org_id': org_id, 'org_tag': req.data?.tag})
            ]);

            if (!orgInfo) return '조직 조회 실패';
            
            let org_level = orgInfo.org_level
            let org_col_nm = org_level + '_ccorg_cd'
            let org_tp = orgInfo.org_tp;
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;

            // 조직정보에 따른 조회 view 변경
            let pl_view = pl_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
            }
            
            // month 파라미터 이후 매출누계 계산
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = []; 
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
            }
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ");

            /**
             * pl 조회 
             * 고객 코드, 고객명, 확보 매출, 미확보 매출, 추정 매출
             * 조회 조건 - 연도, 조직정보, Account코드, 데이터 타입
             */
            const pl_column = ['cstco_cd', 'cstco_nm',
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as sale_secured`,
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as sale_not_secured`,
                `sum(case when src_type = 'D' then 0 else sale_year_amt end)
                    + sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as sale_forecast`,
                ];
            const pl_where = { ...date_condition, [org_col_nm]: orgInfo.org_ccorg_cd, biz_tp_account_cd: account_cd, 'src_type': {'!=':'WO'}};
            const pl_groupBy = ['cstco_cd', 'cstco_nm'];

            // DB 쿼리 실행 (병렬)
            let [pl_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy)
            ]);
            
            // 데이터가 없을 경우 빈배열 return 
            if(!pl_data.length){
                return []
            }

            // 연간 추정을 기준으로 상위 5개의 항목만 
            let a_sale_data = pl_data.sort((oItem1, oItem2) => oItem2.sale_forecast - oItem1.sale_forecast).slice(0, 5);

            // 데이터 가공
            a_sale_data.forEach(o_curr_data => {
                a_result.push({
                    secured: o_curr_data?.sale_secured??0,
                    not_secured: o_curr_data?.sale_not_secured??0,
                    forecast: o_curr_data?.sale_forecast??0,
                    cstco_nm: o_curr_data.cstco_nm.length>0 ? o_curr_data.cstco_nm : `기타(${o_curr_data.cstco_cd})`, // 고객명이 없을 경우 기타(고객 코드)로 변경
                    type: "매출",
                });
            })

            return a_result;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}