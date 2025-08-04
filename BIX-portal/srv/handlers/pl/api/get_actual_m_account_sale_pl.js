const check_user_auth = require('../../function/check_user_auth');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_actual_m_account_sale_pl', async (req) => {
        try {
            /**
             * 핸들러 초기에 권한체크
             */
            await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            let aResult = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            /**
             * pl.wideview_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            const account_org_map = db.entities('common').account_org_map;
            const account_view = db.entities('common').account_view;

            /**
             * 연간목표 테이블
             */
            const target_view = db.entities('common').annual_target;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, org_tp } = req.data;
            const last_year = (Number(year) - 1).toString();

            /**
             * DT 매출 조회용 SELECT 컬럼 - 전사, 부문, 본부 공통으로 사용되는 컬럼 조건 (+ 연, 월, 부문, 본부 조건별 추가)
             */
            let a_sale_column = [];
            let a_sale_total_column = [];
            let a_margin_column = [];
            let a_margin_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
                };
                a_sale_total_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                a_margin_total_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
            };
            let s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            let sale_sum_total_col = "(" + a_sale_total_column.join(' + ') + ') as sale_total_amount_sum';
            let s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            let margin_sum_total_col = "(" + a_margin_total_column.join(' + ') + ') as margin_total_amount_sum';

            const pl_col_list = ['year', 'biz_tp_account_cd', s_sale_column, s_margin_column, sale_sum_total_col, margin_sum_total_col];
            const pl_where_conditions = { 'year': { in: [year, last_year] }, 'src_type': { 'not in': ['WO', 'D'] }, 'biz_tp_account_cd': { '!=': null, and: { 'biz_tp_account_cd': { '!=': '' } } } };
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];

            /**
             * +++++ TBD +++++
             * 권한 체크하여 사용자가 조회 가능한 조직인지 판별 후 코드 진행
             */

            /**
             * org_id 파라미터값으로 조직정보 조회
             * 
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd'])
                .where({ 'org_id': org_id });

            if (!orgInfo) return '조직 조회 실패'; // 화면 조회 시 유효하지 않은 조직코드 입력시 예외처리 추가 필요 throw error
            //조직 정보를 where 조건에 추가
            let org_col_nm = orgInfo.org_level + '_id';
            // ccorg_cd 만 가지고 있는 경우 조회조건으로 사용
            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_column = pl_col_list;
            let pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let pl_groupBy = pl_groupBy_cols;

            let account_map_where = org_col_nm === 'div_id' ? { 'org_ccorg_cd': orgInfo.org_ccorg_cd } : {};

            let pl_view_select;
            if ((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account') {
                pl_view_select = account_pl_view;
            } else {
                pl_view_select = pl_view;
            };

            let target_column = ["target_type_cd", "target_cd", "target_val"];
            let target_where = { target_type: "biz_tp_account_cd", target_cd: { "in": ["A01", "A02", "A03"] } };

            // DB 쿼리 실행 (병렬)
            const [target_data, pl_data, account_data, account_org_map_data, org_full_level_data] = await Promise.all([
                SELECT.from(target_view).columns(target_column).where(target_where),
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']),
                SELECT.from(account_org_map).columns(["biz_tp_account_cd", "org_ccorg_cd"]).where(account_map_where),
                SELECT.from(org_full_level).columns(['org_ccorg_cd', 'org_name', 'org_order']),
            ]);

            // account별로 데이터 반환
            account_org_map_data.forEach(o_map_data => {
                // 금년, 작년 PL
                let o_curr_pl_data = pl_data.find(o_pl_data => o_pl_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd && o_pl_data.year === year);
                let o_last_pl_data = pl_data.find(o_pl_data => o_pl_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd && o_pl_data.year === last_year);
                
                // 매출, 마진, 마진율 목표값
                const target_sale = target_data.find(o_target_data => o_target_data.target_type_cd === o_map_data.biz_tp_account_cd && o_target_data.target_cd === "A01")?.target_val || 0;
                const target_margin = target_data.find(o_target_data => o_target_data.target_type_cd === o_map_data.biz_tp_account_cd && o_target_data.target_cd === "A03")?.target_val || 0;
                const target_margin_rate = target_data.find(o_target_data => o_target_data.target_type_cd === o_map_data.biz_tp_account_cd && o_target_data.target_cd === "A02")?.target_val || 0;
                
                // Account, 조직 데이터
                const o_account_data = account_data.find(o_account_data => o_account_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd);
                const o_org_data = org_full_level_data.find(o_data => o_data.org_ccorg_cd === o_map_data.org_ccorg_cd);

                // 동일한 부문의 데이터
                const o_div_account_data = account_org_map_data.filter(o_data => o_data.org_ccorg_cd === o_map_data.org_ccorg_cd);
                const a_pl_div_data = pl_data.filter(o_pl_data => {
                    if (o_div_account_data.some(o_data => o_data.biz_tp_account_cd === o_pl_data.biz_tp_account_cd) && o_pl_data.year === year) {
                        return true;
                    }
                });

                // 매출
                let o_sale = {
                    org_order: o_org_data.org_order,
                    account_order: o_account_data.sort_order,
                    item_order: 1,
                    div_name: o_org_data.org_name,
                    div_value: a_pl_div_data.reduce((iSum, oData) => iSum += (oData?.sale_amount_sum || 0), 0),
                    account_cd: o_map_data.biz_tp_account_cd,
                    account_nm: o_account_data.biz_tp_account_nm,
                    type: "매출",
                    target_curr_y_value: target_sale,
                    actual_curr_ym_value: o_curr_pl_data?.sale_amount_sum || 0,
                    actual_last_ym_value: o_last_pl_data?.sale_amount_sum || 0,
                }

                // 마진
                let o_margin = {
                    org_order: o_org_data.org_order,
                    account_order: o_account_data.sort_order,
                    item_order: 2,
                    div_name: o_org_data.org_name,
                    div_value: a_pl_div_data.reduce((iSum, oData) => iSum += (oData?.margin_amount_sum || 0), 0),
                    account_cd: o_map_data.biz_tp_account_cd,
                    account_nm: o_account_data.biz_tp_account_nm,
                    type: "마진",
                    target_curr_y_value: target_margin,
                    actual_curr_ym_value: o_curr_pl_data?.margin_amount_sum || 0,
                    actual_last_ym_value: o_last_pl_data?.margin_amount_sum || 0,
                }

                // 마진율
                let o_margin_rate = {
                    org_order: o_org_data.org_order,
                    account_order: o_account_data.sort_order,
                    item_order: 3,
                    div_name: o_org_data.org_name,
                    div_value: (!o_sale.div_value) ? 0 : (o_margin.div_value / o_sale.div_value),
                    account_cd: o_map_data.biz_tp_account_cd,
                    account_nm: o_account_data.biz_tp_account_nm,
                    type: "마진율",
                    target_curr_y_value: target_margin_rate,
                    actual_curr_ym_value: (!o_sale.actual_curr_ym_value) ? 0 : (o_margin.actual_curr_ym_value / o_sale.actual_curr_ym_value),
                    actual_last_ym_value: (!o_sale.actual_last_ym_value) ? 0 : (o_margin.actual_last_ym_value / o_sale.actual_last_ym_value),
                    // "actual_curr_ym_rate": (target_margin_rate === 0) ? 0 : (o_pl_data?.curr_margin_rate ?? 0) / target_margin_rate) ,
                    // "actual_last_ym_rate": (o_pl_data?.last_sale_total_amount_sum ?? 0) === 0 ? 0 : ((o_pl_data?.last_margin ?? 0) / (o_pl_data?.last_sale ?? 0)) / ((o_pl_data?.last_margin_total_amount_sum ?? 0) / (o_pl_data?.last_sale_total_amount_sum ?? 0))                     
                }

                // aResult에 추가
                aResult = aResult.concat([o_sale, o_margin, o_margin_rate]);
            })


            // 최종 정렬
            let aSortFields = [
                { field: "org_order", order: "asc" },
                { field: "account_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];
            aResult = sort_array(aResult, aSortFields);

            return aResult;
        } catch (error) {
            console.error(error);
            return { code: error.code, message: error.message, isError: true }
        }
    });
}