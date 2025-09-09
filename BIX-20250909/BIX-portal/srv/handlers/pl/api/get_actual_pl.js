const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');

module.exports = (srv) => {
    srv.on('get_actual_pl', async (req) => {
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
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)

            /**
             * pl_wideview_org_view [실적]
             */
            const pl_view = db.entities('pl').wideview_org_view;
            /**
             * wideview_view [sg&a 집계]
             */
            const sga_view = db.entities('sga').wideview_view;

            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;

            //1,2레벨 검색시 사용할 자회사 데이터
            const sc_pl_view = db.entities('sc').pl_wideview_view;
            const sc_view = db.entities('sc').wideview_view;

            /**
             * common_org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month }} };
            }

            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_sale_total_column = [];
            const a_margin_column = [];
            const a_margin_total_column = [];
            const a_sga_column = [];
            const a_sga_total_column = [];
            const a_sc_sga_column = [];
            const a_sc_sga_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`ifnull(sum(sale_m${i}_amt),0)`)
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt),0)`)
                    a_sga_column.push(`ifnull(sum(labor_m${i}_amt),0)+ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(iv_m${i}_amt),0)`)
                    a_sc_sga_column.push(`ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(labor_m${i}_amt),0)`)
                };
                a_sale_total_column.push(`ifnull(sum(sale_m${i}_amt),0)`)
                a_margin_total_column.push(`ifnull(sum(margin_m${i}_amt),0)`)
                a_sga_total_column.push(`ifnull(sum(labor_m${i}_amt),0)+ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(iv_m${i}_amt),0)`)
                a_sc_sga_total_column.push(`ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(labor_m${i}_amt),0)`)
            };
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const s_sale_total_column = "(" + a_sale_total_column.join(' + ') + ') as sale_total_amount_sum';
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const s_margin_total_column = "(" + a_margin_total_column.join(' + ') + ') as margin_total_amount_sum';
            const s_sga_column = "(" + a_sga_column.join(' + ') + ') as sga_amount_sum';
            const s_sga_total_column = "(" + a_sga_total_column.join(' + ') + ') as sga_total_amount_sum';
            const s_sc_sga_column = "(" + a_sc_sga_column.join(' + ') + ') as sc_sga_amount_sum';
            const s_sc_sga_total_column = "(" + a_sc_sga_total_column.join(' + ') + ') as sc_sga_total_amount_sum';

            // pl 검색 조건
            const pl_col_list = ['year', s_sale_column, s_margin_column, s_sale_total_column, s_margin_total_column];
            const pl_where_conditions = date_where;
            const pl_groupBy_cols = ['year'];

            /**
             * SG&A 조회용 컬럼
             * is_total_cc false = 사업 / true = 전사
             */
            const sga_col_list = ['year', 'is_total_cc', s_sga_column, s_sga_total_column];
            const sga_where_conditions = date_where;
            const sga_groupBy_cols = ['year', 'is_total_cc'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo){return '조직 조회 실패';}

            // 조직 정보
            const org_col_nm = orgInfo.org_level+'_id';

            // pl 검색 조건
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { [org_col_nm]: org_id, and : {...pl_where_conditions}};
            const pl_groupBy = pl_groupBy_cols;

            // sga 검색 조건
            const sga_column = sga_col_list;
            let sga_where
            if(org_col_nm.includes('lv1')){
                sga_where = sga_where_conditions;
            }else if(org_col_nm.includes('lv2')){
                sga_where = { [org_col_nm]: { '=' : org_id, or:{'ccorg_cd' : '999990'}}, and:{...sga_where_conditions} };
            }else{
                sga_where = { [org_col_nm]: org_id, and:{...sga_where_conditions} };
            }
            const sga_groupBy = sga_groupBy_cols;

            //pl_view 선택
            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            };
            // DB 쿼리 실행 (병렬)
            const [query, query_target, sga_query] = await Promise.all([
                // PL 실적, 목표 조회
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                get_org_target(req,year,['A01','A02','A03','A04','C01','C02','C08'],'org'),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy)
            ]);

            //1,2레벨 검색시 사용할 자회사 데이터
            let sc_pl_query, sc_query;
            if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id'){
                [sc_pl_query, sc_query] = await Promise.all([
                    SELECT.from(sc_pl_view).columns(pl_column).where(date_where).groupBy('year'),
                    SELECT.from(sc_view).columns(['year', s_sc_sga_column, s_sc_sga_total_column]).where(date_where).groupBy('year')//사업 sga에 포함
                ]);
            }

            // 데이터 정리
            const pl_curr_y_row = query.find(o => o.year === year),
                pl_last_y_row = query.find(o => o.year === last_year),
                sga_curr_y_row = sga_query.find(o => o.year === year && o.is_total_cc === false),
                sga_last_y_row = sga_query.find(o => o.year === last_year && o.is_total_cc === false),
                sga_exp_curr_y_row = sga_query.find(o => o.year === year && o.is_total_cc === true),
                sga_exp_last_y_row = sga_query.find(o => o.year === last_year && o.is_total_cc === true),
                curr_target = query_target.find(target => target.org_id === org_id);

            //1,2레벨 검색시 사용할 자회사 데이터
            //자회사 데이터 추가는 좌측 통합 테이블에서만 추가. 따라서 우측 디테일 값과 다를 수 있음.
            if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id'){
                const sc_pl_curr_y_row = sc_pl_query.find(o => o.year === year);
                const sc_pl_last_y_row = sc_pl_query.find(o => o.year === last_year);
                const sc_sga_curr_y_row = sc_query.find(o => o.year === year);
                const sc_sga_last_y_row = sc_query.find(o => o.year === last_year);

                if(sc_pl_curr_y_row){
                    pl_curr_y_row.sale_amount_sum = (pl_curr_y_row.sale_amount_sum || 0) + (sc_pl_curr_y_row?.sale_amount_sum ?? 0);
                    pl_curr_y_row.sale_total_amount_sum = (pl_curr_y_row.sale_total_amount_sum || 0) + (sc_pl_curr_y_row?.sale_total_amount_sum ?? 0);
                    pl_curr_y_row.margin_amount_sum = (pl_curr_y_row.margin_amount_sum || 0) + (sc_pl_curr_y_row?.margin_amount_sum ?? 0);
                    pl_curr_y_row.margin_total_amount_sum = (pl_curr_y_row.margin_total_amount_sum || 0) + (sc_pl_curr_y_row?.margin_total_amount_sum ?? 0);
                }

                if(sc_pl_last_y_row){
                    pl_last_y_row.sale_amount_sum = (pl_last_y_row.sale_amount_sum || 0) + (sc_pl_last_y_row?.sale_amount_sum ?? 0);
                    pl_last_y_row.sale_total_amount_sum = (pl_last_y_row.sale_total_amount_sum || 0) + (sc_pl_last_y_row?.sale_total_amount_sum ?? 0);
                    pl_last_y_row.margin_amount_sum = (pl_last_y_row.margin_amount_sum || 0) + (sc_pl_last_y_row?.margin_amount_sum ?? 0);
                    pl_last_y_row.margin_total_amount_sum = (pl_last_y_row.margin_total_amount_sum || 0) + (sc_pl_last_y_row?.margin_total_amount_sum ?? 0);
                }

                if(sc_sga_curr_y_row){
                    sga_curr_y_row.sga_amount_sum = (sga_curr_y_row.sga_amount_sum || 0) + (sc_sga_curr_y_row?.sc_sga_amount_sum ?? 0);
                    sga_curr_y_row.sga_total_amount_sum = (sga_curr_y_row.sga_total_amount_sum || 0) + (sc_sga_curr_y_row?.sc_sga_total_amount_sum ?? 0);
                }

                if(sc_sga_last_y_row){
                    sga_last_y_row.sga_amount_sum = (sga_last_y_row.sga_amount_sum || 0) + (sc_sga_last_y_row?.sc_sga_amount_sum ?? 0);
                    sga_last_y_row.sga_total_amount_sum = (sga_last_y_row.sga_total_amount_sum || 0) + (sc_sga_last_y_row?.sc_sga_total_amount_sum ?? 0);
                }
            }

            const sale_data =
            {
                "display_order": 1,
                "type": "매출",
                "target_curr_y_value": (curr_target?.target_sale ?? 0),
                "actual_curr_ym_value": pl_curr_y_row?.["sale_amount_sum"] ?? 0,
                "actual_last_ym_value": pl_last_y_row?.["sale_amount_sum"] ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_sale ?? 0) !== 0 ? (pl_curr_y_row?.["sale_amount_sum"] ?? 0) / ((curr_target.target_sale) * 100000000) : 0,
                "actual_last_ym_rate": (pl_last_y_row?.sale_total_amount_sum ?? 0) !== 0 ? (pl_last_y_row?.["sale_amount_sum"] ?? 0) / (pl_last_y_row?.sale_total_amount_sum) : 0 // 작년1~마감월 매출 / 작년1~12 매출
            };
            oResult.push(sale_data);

            const margin_data =
            {
                "display_order": 2,
                "type": "마진",
                "target_curr_y_value": (curr_target?.target_margin ?? 0),
                "actual_curr_ym_value": pl_curr_y_row?.["margin_amount_sum"] ?? 0,
                "actual_last_ym_value": pl_last_y_row?.["margin_amount_sum"] ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_margin ?? 0) !== 0 ? (pl_curr_y_row?.["margin_amount_sum"] ?? 0) / ((curr_target.target_margin) * 100000000) : 0,
                "actual_last_ym_rate": (pl_last_y_row?.margin_total_amount_sum ?? 0) !== 0 ? (pl_last_y_row?.["margin_amount_sum"] ?? 0) / (pl_last_y_row?.margin_total_amount_sum) : 0 // 작년1~마감월 마진 / 작년1~12 마진
            };
            oResult.push(margin_data);

            const margin_rate_data =
            {
                "display_order": 3,
                "type": "마진율",
                "target_curr_y_value": (curr_target?.target_margin_rate ?? 0) / 100,
                "actual_curr_ym_value": sale_data["actual_curr_ym_value"] !== 0 ? margin_data["actual_curr_ym_value"] / sale_data["actual_curr_ym_value"] : 0,
                "actual_last_ym_value": sale_data["actual_last_ym_value"] !== 0 ? margin_data["actual_last_ym_value"] / sale_data["actual_last_ym_value"] : 0,
                "actual_curr_ym_rate": 0,
                "actual_last_ym_rate": 0
            };
            oResult.push(margin_rate_data);

            const sga_data =
            {
                "display_order": 4,
                "type": "사업 SG&A",
                "target_curr_y_value": (curr_target?.target_sga ?? 0),
                "actual_curr_ym_value": sga_curr_y_row?.["sga_amount_sum"] ?? 0,
                "actual_last_ym_value": sga_last_y_row?.["sga_amount_sum"] ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_sga ?? 0) === 0 ? 0 : (sga_curr_y_row?.["sga_amount_sum"] ?? 0) / ((curr_target?.target_sga) * 100000000),
                "actual_last_ym_rate": (sga_last_y_row?.sga_total_amount_sum ?? 0) === 0 ? 0 : (sga_last_y_row?.["sga_amount_sum"] ?? 0) / (sga_last_y_row.sga_total_amount_sum)
            };
            oResult.push(sga_data);

            // 공헌이익 [마진 - 사업SG&A]
            const contribution_data =
            {
                "display_order": 5,
                "type": "공헌이익",
                "target_curr_y_value": (curr_target?.target_cont_profit ?? 0),
                "actual_curr_ym_value": margin_data["actual_curr_ym_value"] - (sga_curr_y_row?.["sga_amount_sum"] ?? 0),
                "actual_last_ym_value": margin_data["actual_last_ym_value"] - (sga_last_y_row?.["sga_amount_sum"] ?? 0),
                "actual_curr_ym_rate": (curr_target?.target_cont_profit ?? 0) === 0 ? 0 : (margin_data["actual_curr_ym_value"] - (sga_curr_y_row?.["sga_amount_sum"] ?? 0)) / ((curr_target?.target_cont_profit ?? 0) * 100000000),
                "actual_last_ym_rate": ((pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_total_amount_sum ?? 0)) === 0 ? 0 : (margin_data["actual_last_ym_value"] - (sga_last_y_row?.["sga_amount_sum"] ?? 0)) / ((pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_total_amount_sum ?? 0)) // 작년1~마감월 (마진 - 사업sg&a) / 작년1~12 (마진 - 사업sg&a)
            };
            oResult.push(contribution_data);

            // 전사 SG&A
            const sga_total_data =
            {
                "display_order": 6,
                "type": "전사 SG&A",
                "target_curr_y_value": (curr_target?.target_total_sga ?? 0),
                "actual_curr_ym_value": sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0,
                "actual_last_ym_value": sga_exp_last_y_row?.["sga_amount_sum"] ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_total_sga ?? 0) === 0 ? 0 : (sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0)/((curr_target.target_total_sga) * 100000000),
                "actual_last_ym_rate": (sga_exp_last_y_row?.sga_total_amount_sum ?? 0) === 0 ? 0 : (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0) / (sga_exp_last_y_row.sga_total_amount_sum)
            };
            oResult.push(sga_total_data);

            // 영업이익 [공헌이익 - 전사 SG&A]
            const profit_data =
            {
                "display_order": 7,
                "type": "영업이익",
                "target_curr_y_value": (curr_target?.target_sale_profit ?? 0),
                "actual_curr_ym_value": (contribution_data["actual_curr_ym_value"]) - (sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0),
                "actual_last_ym_value": (contribution_data["actual_last_ym_value"]) - (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0),
                "actual_curr_ym_rate": (curr_target?.target_sale_profit ?? 0) === 0 ? 0 : ((contribution_data["actual_curr_ym_value"]) - (sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0)) / ((curr_target.target_sale_profit) * 100000000),
                "actual_last_ym_rate": (((pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_total_amount_sum ?? 0)) - (sga_exp_last_y_row?.sga_total_amount_sum ?? 0)) === 0 ? 0 : ((contribution_data["actual_last_ym_value"]) - (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0)) / (((pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_total_amount_sum ?? 0)) - (sga_exp_last_y_row?.sga_total_amount_sum ?? 0)) // 작년1~마감월 ((마진 - 사업sg&a)-전사sg&a) / 작년1~12 ((마진 - 사업sg&a)-전사sg&a)
            };
            oResult.push(profit_data);

            const contribution_total_last = (pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_total_amount_sum ?? 0);//작년1~12월 공헌이익
            const profit_total_last = contribution_total_last - (sga_exp_last_y_row?.sga_total_amount_sum ?? 0); //작년1~12월 영업이익
            // 영업이익률 데이터 [영업이익/매출]
            const profit_rate_data =
            {
                "display_order": 8,
                "type": "영업이익률",
                "target_curr_y_value": (curr_target?.target_sale ?? 0) === 0 ? 0 : (curr_target?.target_sale_profit ?? 0) / (curr_target.target_sale),
                "actual_curr_ym_value": (pl_curr_y_row?.["sale_amount_sum"] ?? 0) !== 0 ? profit_data["actual_curr_ym_value"] / pl_curr_y_row?.["sale_amount_sum"] : 0,
                "actual_last_ym_value": (pl_last_y_row?.["sale_amount_sum"] ?? 0) !== 0 ? profit_data["actual_last_ym_value"] / pl_last_y_row?.["sale_amount_sum"] : 0,
                "actual_curr_ym_rate": (curr_target?.target_sale ?? 0) === 0 || (pl_curr_y_row?.["sale_amount_sum"] ?? 0) === 0 || (curr_target?.target_sale_profit ?? 0) === 0 ? 0 : (profit_data["actual_curr_ym_value"] / pl_curr_y_row?.["sale_amount_sum"]) / ((curr_target?.target_sale_profit ?? 0) / (curr_target?.target_sale)),
                "actual_last_ym_rate": (pl_last_y_row?.sale_total_amount_sum ?? 0) === 0 || (pl_last_y_row?.["sale_amount_sum"] ?? 0) !== 0 ? (profit_data["actual_last_ym_value"] / pl_last_y_row?.["sale_amount_sum"]) / (profit_total_last / (pl_last_y_row?.sale_total_amount_sum ?? 0)) : 0 // 작년1~마감월 (((마진 - 사업sg&a)-전사sg&a)/매출) / 작년1~12 (((마진 - 사업sg&a)-전사sg&a)/매출)
            };
            oResult.push(profit_rate_data);
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};