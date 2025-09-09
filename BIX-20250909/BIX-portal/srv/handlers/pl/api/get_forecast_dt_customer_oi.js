const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on("get_forecast_dt_customer_oi", async (req) => {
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
            const db = await cds.connect.to("db");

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
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            const { year, month, org_id } = req.data;

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'lv3_ccorg_cd', 'org_ccorg_cd','org_tp']).where({ org_id: org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) return "조직 조회 실패"; // 화면 조회 시 유효하지 않은ㄹ 조직코드 입력시 예외처리 추가 필요 throw error

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_ccorg_cd';
            let org_ccorg_cd = orgInfo.org_ccorg_cd;
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;

            // 조직정보에 따른 조회 view 변경
            let pl_view = pl_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
            }
            const dt_year_data = await SELECT.from(pl_view).columns(['year']).where({ 'src_type': { '!=': 'WA' }, 'year': {'!=': year} }).groupBy('year')
            let a_year = [...new Set(dt_year_data.map(dt => dt.year))]
            const date_condition  = month === '12' ? {year : {in : a_year}, or: {year : year, month: {'>=' : month}}} : {year : {in : a_year}, or: {year : year, month: month}}

            // month 파라미터 이후 월 매출 데이터(미확보)
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = [];
            for (let i = 12; i >= i_index; i--) {
                aForecastSale.push(`sale_m${i}_amt`);
            }
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ")

            /**
             * DT 매출 조회용 SELECT 컬럼
             * 연도, 고객사 코드, 고객사 명, 추정
             * 조건 - 데이터 타입
             */
            const dt_pl_col_list = [
                'year', 'cstco_cd', 'cstco_nm', `sum(case when src_type = 'D' then ${s_forecast_sale} else sale_year_amt end) as sale_year_sum`];
            const dt_pl_where_conditions = { 'src_type': { '!=': 'WA' }, and: {...date_condition} };
            const dt_pl_groupBy = ['year', 'cstco_cd', 'cstco_nm'];

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let dt_pl_where = org_level === 'lv1' ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_col_nm]: org_ccorg_cd, };
            
            // DB 쿼리 실행 (병렬)
            const [dt_pl_data] = await Promise.all([
                SELECT.from(pl_view).columns(dt_pl_col_list).where(dt_pl_where).groupBy(...dt_pl_groupBy).orderBy('cstco_nm'),
            ]);

            // pl 데이터가 없을 경우 빈배열 return
            if(!dt_pl_data.length){
                return []
            }

            // 합계 데이터
            let o_total = {
                "sort_order": 0,
                "id": 'total',
                "name": "합계",
            }
            
            // 데이터를 고객사 별 연도합계 데이터로 정리
            let o_result_data = {}
            
            dt_pl_data.forEach((o_pl_data, index) => {
                const year = o_pl_data.year;

                if (!o_result_data[`${o_pl_data.cstco_cd}`]) {
                    o_result_data[`${o_pl_data.cstco_cd}`] = { id: o_pl_data.cstco_cd, name: (o_pl_data?.cstco_nm??'').length>0 ? o_pl_data.cstco_nm : `기타(${o_pl_data.cstco_cd})`, };
                }
                o_result_data[`${o_pl_data.cstco_cd}`][year] = (o_result_data[`${o_pl_data.cstco_cd}`][year] || 0) + o_pl_data.sale_year_sum
                o_result_data[`${o_pl_data.cstco_cd}`]['total_sale'] = (o_result_data[`${o_pl_data.cstco_cd}`]['total_sale'] || 0) + o_pl_data.sale_year_sum
                o_result_data[`${o_pl_data.cstco_cd}`]['sort_order'] = index + 1;

                o_total['total_sale'] = (o_total['total_sale'] || 0) + o_pl_data.sale_year_sum;
                o_total[year] = (o_total[year] || 0) + o_pl_data.sale_year_sum;
            })

            //객체 데이터를 배열로 변경
            const a_result = Object.values(o_result_data)

            oResult.push(o_total, ...a_result)

            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};
