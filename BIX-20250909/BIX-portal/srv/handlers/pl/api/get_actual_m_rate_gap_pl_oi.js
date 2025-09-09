const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const get_br = require('../../function/get_br');

module.exports = (srv) => {
    srv.on('get_actual_m_rate_gap_pl_oi', async (req) => {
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
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;
        
            /**
             * common_org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;

            const sga_view = db.entities('sga').wideview_view;
            const dt_view = db.entities('pl').wideview_dt_view;
            const non_mm_view = db.entities('pl').wideview_non_mm_view;
            //org_tp:account, hybrid일 경우 사용
            const account_dt_view = db.entities('pl').wideview_account_dt_view;
            const account_non_mm_view = db.entities('pl').wideview_account_non_mm_view;

            //1,2레벨 검색시 사용할 자회사 데이터
            const sc_pl_view = db.entities('sc').pl_wideview_view;
            const sc_view = db.entities('sc').wideview_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id , org_tp, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month }} };
            }

            // QUERY 공통 파라미터 선언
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
                    a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`);
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`);
                    a_sga_column.push(`ifnull(sum(labor_m${i}_amt), 0)+ifnull(sum(exp_m${i}_amt), 0)+ifnull(sum(iv_m${i}_amt), 0)`);
                    a_sc_sga_column.push(`ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(labor_m${i}_amt),0)`);
                };
                a_sale_total_column.push(`ifnull(sum(sale_m${i}_amt), 0)`);
                a_margin_total_column.push(`ifnull(sum(margin_m${i}_amt), 0)`);
                a_sga_total_column.push(`ifnull(sum(labor_m${i}_amt),0)+ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(iv_m${i}_amt),0)`);
                a_sc_sga_total_column.push(`ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(labor_m${i}_amt),0)`);
            };
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const s_sale_total_column = "(" + a_sale_total_column.join(' + ') + ') as sale_total_amount_sum';
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const s_margin_total_column = "(" + a_margin_total_column.join(' + ') + ') as margin_total_amount_sum';
            const s_sga_column = "(" + a_sga_column.join(' + ') + ') as sga_amount_sum';
            const s_sga_total_column = "(" + a_sga_total_column.join(' + ') + ') as sga_amount_y_sum';
            const s_sc_sga_column = "(" + a_sc_sga_column.join(' + ') + ') as sga_amount_sum';
            const s_sc_sga_total_column = "(" + a_sc_sga_total_column.join(' + ') + ') as sga_amount_y_sum';

            //pl 검색 조건
            const pl_col_list = ['year', 'lv3_ccorg_cd', s_sale_column, s_margin_column, s_sale_total_column, s_margin_total_column];
            const pl_where_conditions = date_where;
            const pl_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            //dt 검색 조건
            const dt_pl_col_list = ['year', s_sale_column, s_sale_total_column];
            const dt_pl_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const dt_pl_groupBy_cols = ['year'];

            //sga 검색 조건
            const sga_col_list = ['year', 'lv3_ccorg_cd', s_sga_total_column, s_sga_column];
            const sga_where_conditions = { 'is_total_cc': { in: [false, null] }, and:{...date_where} };
            const sga_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            //nonmm 검색 조건
            const non_mm_col_list = ['year', s_sale_column, s_sale_total_column];
            const non_mm_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const non_mm_groupBy_cols = ['year'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','org_tp']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) return '조직 조회 실패';

            // 조직 정보
            const org_col_nm = orgInfo.org_level+'_ccorg_cd';

            //pl 최종 검색 조건
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_ccorg_cd' ? pl_where_conditions : { [org_col_nm]: orgInfo.org_ccorg_cd, and:{...pl_where_conditions} };
            const pl_groupBy = pl_groupBy_cols;

            //dt 최종 검색 조건
            const dt_pl_column = dt_pl_col_list;
            const dt_pl_where = org_col_nm === 'lv1_ccorg_cd' ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_col_nm]: orgInfo.org_ccorg_cd };
            const dt_pl_groupBy = dt_pl_groupBy_cols;

            //sga 최종 검색 조건
            const sga_column = sga_col_list;
            const sga_where = org_col_nm === 'lv1_ccorg_cd' ? sga_where_conditions : { ...sga_where_conditions, [org_col_nm]: orgInfo.org_ccorg_cd };
            const sga_groupBy = sga_groupBy_cols;

            //nonmm 최종 검색 조건
            const non_mm_column = non_mm_col_list;
            const non_mm_where = org_col_nm === 'lv1_ccorg_cd' ? non_mm_where_conditions : { ...non_mm_where_conditions, [org_col_nm]: orgInfo.org_ccorg_cd };
            const non_mm_groupBy = non_mm_groupBy_cols;

            //조건에 따른 view 선택
            let pl_view_select, dt_view_select, nonmm_view_select;
            if((org_col_nm !== 'lv1_ccorg_cd' || org_col_nm !== 'lv2_ccorg_cd') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account'){
                pl_view_select = account_pl_view;
                dt_view_select = account_dt_view;
                nonmm_view_select = account_non_mm_view;
            }else{
                pl_view_select = pl_view;
                dt_view_select = dt_view;
                nonmm_view_select = non_mm_view;
            };

            // DB 쿼리 실행 (병렬)
            const [query, query_target, dt_pl_data, sga_query, non_mm, br_data] = await Promise.all([
                // PL 실적, 목표 조회
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                get_org_target(req,year, ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'B02', 'B04'],'org'),
                SELECT.from(dt_view_select).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(nonmm_view_select).columns(non_mm_column).where(non_mm_where).groupBy(...non_mm_groupBy),
                get_br(req, orgInfo, 'actual')
            ]);

            //1,2레벨 검색시 사용할 자회사 데이터
            let sc_pl_query, sc_query;
            if(org_col_nm === 'lv1_ccorg_cd' || org_col_nm === 'lv2_ccorg_cd'){
                [sc_pl_query, sc_query] = await Promise.all([
                    SELECT.from(sc_pl_view).columns(['year', s_sale_column, s_margin_column, s_sale_total_column, s_margin_total_column]).where(date_where).groupBy('year'),
                    SELECT.from(sc_view).columns(['year', s_sc_sga_column, s_sc_sga_total_column]).where(date_where).groupBy('year')//사업 sga에 포함
                ]);
            }

            // 검색한 데이터 1차 필터링
            const a_pl_filtered_curr_y_row = query.filter(o => o.year === year),
                a_pl_filtered_last_y_row = query.filter(o => o.year === last_year),
                a_pl_rohc_filtered_curr_y_row = query.filter(o => o.year === year && o.lv3_ccorg_cd !== "610000"),
                a_pl_rohc_filtered_last_y_row = query.filter(o => o.year === last_year && o.lv3_ccorg_cd !== "610000"),
                a_sga_filtered_curr_y_row = sga_query.filter(o => o.year === year),
                a_sga_filtered_last_y_row = sga_query.filter(o => o.year === last_year),
                a_sga_rohc_filtered_curr_y_row = sga_query.filter(o => o.year === year && o.lv3_ccorg_cd !== "610000"),
                a_sga_rohc_filtered_last_y_row = sga_query.filter(o => o.year === last_year && o.lv3_ccorg_cd !== "610000")

            //1,2레벨 검색시 사용할 자회사 데이터
            if(org_col_nm === 'lv1_ccorg_cd' || org_col_nm === 'lv2_ccorg_cd'){
                const sc_pl_curr_y_row = sc_pl_query.find(o => o.year === year);
                const sc_pl_last_y_row = sc_pl_query.find(o => o.year === last_year);
                const sc_sga_curr_y_row = sc_query.find(o => o.year === year);
                const sc_sga_last_y_row = sc_query.find(o => o.year === last_year);

                if(sc_pl_curr_y_row){
                    a_pl_filtered_curr_y_row.push(sc_pl_curr_y_row);
                    a_pl_rohc_filtered_curr_y_row.push(sc_pl_curr_y_row);
                };

                if(sc_pl_last_y_row){
                    a_pl_filtered_last_y_row.push(sc_pl_last_y_row);
                    a_pl_rohc_filtered_last_y_row.push(sc_pl_last_y_row);
                };

                if(sc_sga_curr_y_row){
                    a_sga_filtered_curr_y_row.push(sc_sga_curr_y_row);
                    a_sga_rohc_filtered_curr_y_row.push(sc_sga_curr_y_row);
                };

                if(sc_sga_last_y_row){
                    a_sga_filtered_last_y_row.push(sc_sga_last_y_row);
                    a_sga_rohc_filtered_last_y_row.push(sc_sga_last_y_row);
                };
            };

            // 데이터 가공
            const pl_curr_y_row = { sale_amount_sum: a_pl_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sale_amount_sum, 0), margin_amount_sum: a_pl_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0) },
                pl_last_y_row = { sale_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sale_amount_sum, 0), sale_total_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sale_total_amount_sum, 0), margin_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                pl_rohc_curr_y_row = { margin_amount_sum: a_pl_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0) },
                pl_rohc_last_y_row = { margin_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                sga_curr_y_row = { sga_amount_sum: a_sga_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0)},
                sga_last_y_row = { sga_amount_sum: a_sga_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0), sga_amount_y_sum: a_sga_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_y_sum, 0)},
                sga_rohc_curr_y_row = { sga_amount_sum: a_sga_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0) },
                sga_rohc_last_y_row = { sga_amount_sum: a_sga_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0), sga_amount_y_sum: a_sga_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_y_sum, 0) },
                dt_pl_curr_y_row = dt_pl_data.find(o => o.year === year),
                dt_pl_last_y_row = dt_pl_data.find(o => o.year === last_year),
                curr_non_mm = non_mm.find(a => a.year === year),
                last_non_mm = non_mm.find(a => a.year === last_year);
                
            const curr_target = query_target.find(o => o.org_id === org_id),
                last_target = {
                    "target_year": last_year,
                    "target_dt_sale": dt_pl_last_y_row?.sale_total_amount_sum ?? 0,
                    "target_margin": pl_last_y_row?.margin_total_amount_sum ?? 0,
                    "target_margin_rate": (pl_last_y_row?.sale_total_amount_sum ?? 0) === 0 ? 0 : ((pl_last_y_row?.margin_total_amount_sum ?? 0) / pl_last_y_row.sale_total_amount_sum)*100,
                    "target_sale": pl_last_y_row?.sale_total_amount_sum ?? 0,
                    "target_br_mm": br_data[0]?.MM_LAST_SECURED ?? 0,
                    "target_rohc":(br_data[0]?.LAST_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.margin_total_amount_sum ?? 0) - (sga_rohc_last_y_row?.sga_amount_y_sum ?? 0)) / (br_data[0]?.LAST_ROHC_LABOR ?? 0) : 0,
                    "target_cont_profit": (pl_last_y_row?.margin_total_amount_sum ?? 0) - (sga_last_y_row?.sga_amount_y_sum ?? 0),
                    "target_non_mm": last_non_mm?.sale_total_amount_sum ?? 0
                },
                curr_br = br_data[0]?.MM_M_SECURED ?? 0,
                last_br = br_data[0]?.MM_M_LAST_SECURED ?? 0,    
                curr_rohc = (br_data[0]?.M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_curr_y_row?.["sga_amount_sum"] ?? 0)) / br_data[0].M_ROHC_LABOR : 0,
                last_rohc = (br_data[0]?.LAST_M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_last_y_row?.["sga_amount_sum"] ?? 0)) / br_data[0].LAST_M_ROHC_LABOR : 0,    
                curr_margin_rate = (pl_curr_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0: ((pl_curr_y_row?.["margin_amount_sum"] ?? 0) / (pl_curr_y_row?.["sale_amount_sum"] ?? 0))*100,
                last_margin_rate = (pl_last_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0: ((pl_last_y_row?.["margin_amount_sum"] ?? 0) / (pl_last_y_row?.["sale_amount_sum"] ?? 0))*100,
                curr_contribution = (pl_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_curr_y_row?.["sga_amount_sum"] ?? 0),
                last_contribution = (pl_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_last_y_row?.["sga_amount_sum"] ?? 0);

            const sale_curr_rate = (curr_target?.target_sale ?? 0) === 0 ? 0 : ((pl_curr_y_row?.sale_amount_sum ?? 0) / ((curr_target?.target_sale ?? 0)*100000000)) * 100;
            const sale_last_rate = (last_target?.target_sale ?? 0) === 0 ? 0 : ((pl_last_y_row?.sale_amount_sum ?? 0) / (last_target?.target_sale ?? 0)) * 100;
            const margin_curr_rate = (curr_target?.target_margin ?? 0) === 0 ? 0 : ((pl_curr_y_row?.margin_amount_sum ?? 0) / ((curr_target?.target_margin ?? 0)*100000000)) * 100;
            const margin_last_rate = (last_target?.target_margin ?? 0) === 0 ? 0 : ((pl_last_y_row?.margin_amount_sum ?? 0) / (last_target?.target_margin ?? 0)) * 100;
            const margin_rate_curr_rate = (curr_target?.target_margin_rate ?? 0) === 0 ? 0 : (curr_margin_rate / (curr_target?.target_margin_rate ?? 0)) * 100;
            const margin_rate_last_rate = (last_target?.target_margin_rate ?? 0) === 0 ? 0 : (last_margin_rate / (last_target?.target_margin_rate ?? 0)) * 100;
            const dt_curr_rate = (curr_target?.target_dt_sale ?? 0) === 0 ? 0 : ((dt_pl_curr_y_row?.sale_amount_sum ?? 0) / ((curr_target?.target_dt_sale ?? 0)*100000000)) * 100;
            const dt_last_rate = (last_target?.target_dt_sale ?? 0) === 0 ? 0 : ((dt_pl_last_y_row?.sale_amount_sum ?? 0) / (last_target?.target_dt_sale ?? 0)) * 100;
            const br_mm_curr_rate = (curr_target?.target_br_mm ?? 0) === 0 ? 0 : (curr_br / ((curr_target?.target_br_mm ?? 0)/100)) * 100;
            const br_mm_last_rate = (last_target?.target_br_mm ?? 0) === 0 ? 0 : (last_br / (last_target?.target_br_mm ?? 0)) * 100;
            const rohc_curr_rate = (curr_target?.target_rohc ?? 0) === 0 ? 0 : (curr_rohc / (curr_target?.target_rohc ?? 0)) * 100;
            const rohc_last_rate = (last_target?.target_rohc ?? 0) === 0 ? 0 : (last_rohc / (last_target?.target_rohc ?? 0)) * 100;
            const contribution_curr_rate = (curr_target?.target_cont_profit ?? 0) === 0 ? 0 : curr_contribution / ((curr_target?.target_cont_profit ?? 0)*100000000) * 100;
            const contribution_last_rate = (last_target?.target_cont_profit ?? 0) === 0 ? 0 : last_contribution / (last_target?.target_cont_profit ?? 0) * 100;
            const nonmm_curr_rate = (curr_target?.target_non_mm ?? 0) === 0 ? 0 : (curr_non_mm?.sale_amount_sum ?? 0) / ((curr_target?.target_non_mm ?? 0)*100000000) * 100;
            const nonmm_last_rate = (last_target?.target_non_mm ?? 0) === 0 ? 0 : (last_non_mm?.sale_amount_sum ?? 0) / (last_target?.target_non_mm ?? 0) * 100;
   
            const temp_data =
                {
                    sale_gap : sale_curr_rate - sale_last_rate,//전사, biz, cloud
                    margin_gap : margin_curr_rate - margin_last_rate,//전사
                    margin_rate_gap : margin_rate_curr_rate - margin_rate_last_rate,//전사, service, cloud
                    dt_gap : dt_curr_rate - dt_last_rate,//전사, service, biz, cloud
                    br_mm_gap : br_mm_curr_rate - br_mm_last_rate,//service, cloud
                    rohc_gap : rohc_curr_rate - rohc_last_rate,//service, biz, cloud
                    contribution_gap : contribution_curr_rate - contribution_last_rate,//biz, cloud
                    nonmm_gap : nonmm_curr_rate - nonmm_last_rate //cloud
                };

            oResult.push(temp_data);
            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};