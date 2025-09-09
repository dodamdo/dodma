const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const sort_array = require('../../function/sort_array');
const get_org_target = require('../../function/get_org_target');

module.exports = (srv) => {
    srv.on('get_actual_m_account_sale_pl', async (req) => {
        try {
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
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
             */
            const org_full_level = db.entities('common').org_full_level_view;

            //account org mapping 용
            const account_org_map = db.entities('common').account_org_map;

            //account 데이터
            const account_view = db.entities('common').account_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, org_tp, version_month } = req.data;
            let date_where = { 'year' : year, 'month' : version_month };
            if(month === '12'){
                date_where = { 'year' : year, 'month' : { '>=' : version_month } };
            }

            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_sale_total_column = [];
            const a_margin_column = [];
            const a_margin_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
                };
                a_sale_total_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                a_margin_total_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
            };
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const sale_sum_total_col = "(" + a_sale_total_column.join(' + ') + ') as sale_total_amount_sum';
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const margin_sum_total_col = "(" + a_margin_total_column.join(' + ') + ') as margin_total_amount_sum';

            const pl_col_list = ['year', 'biz_tp_account_cd', s_sale_column, s_margin_column, sale_sum_total_col, margin_sum_total_col];
            const pl_where_conditions = { 'src_type': { 'not in': ['WO', 'D'] }, 'biz_tp_account_cd': { '!=': null, and: { 'biz_tp_account_cd': { '!=': '' } } }, and:{...date_where} };
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) {return '조직 조회 실패';}

            //조직 정보
            const org_col_nm = orgInfo.org_level + '_id';

            //pl 검색 조건
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            const pl_groupBy = pl_groupBy_cols;

            //account org mapping 용 where 조건
            const account_map_where = org_col_nm === 'div_id' ? { 'org_ccorg_cd': orgInfo.org_ccorg_cd } : {};

            //pl_view 선택
            let pl_view_select;
            if ((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account') {
                pl_view_select = account_pl_view;
            } else {
                pl_view_select = pl_view;
            }

            // DB 쿼리 실행 (병렬)
            const [target_data, pl_data, account_data, account_org_map_data, org_full_level_data] = await Promise.all([
                get_org_target(req,year, ['A01', 'A02', 'A03'],'account'),
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']).where({'tag' : req.data?.tag}),
                SELECT.from(account_org_map).columns(["biz_tp_account_cd", "org_ccorg_cd"]).where(account_map_where),
                SELECT.from(org_full_level).columns(['org_ccorg_cd', 'org_name', 'org_order']).where({ 'org_tag' : req.data?.tag })
            ]);

            // account별로 데이터 반환
            account_org_map_data.forEach(o_map_data => {
                // 금년, 작년 PL
                const o_curr_pl_data = pl_data.find(o_pl_data => o_pl_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd && o_pl_data.year === year);
                
                // 매출, 마진 목표값
                const target_sale = target_data.find(o_target_data => o_target_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd)?.target_sale || 0;
                const target_margin = target_data.find(o_target_data => o_target_data.biz_tp_account_cd === o_map_data.biz_tp_account_cd)?.target_margin || 0;
                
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
                    actual_curr_ym_value: o_curr_pl_data?.sale_amount_sum || 0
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
                    actual_curr_ym_value: o_curr_pl_data?.margin_amount_sum || 0
                }

                // aResult에 추가
                aResult = aResult.concat([o_sale, o_margin]);
            })

            // 최종 정렬
            const a_sort_field = [
                { field: "org_order", order: "asc" },
                { field: "account_order", order: "asc" },
                { field: "item_order", order: "asc" }
            ];
            aResult = sort_array(aResult, a_sort_field);

            return aResult;
        } catch (error) {
            console.error(error);
            return { code: error.code, message: error.message, isError: true }
        }
    });
}