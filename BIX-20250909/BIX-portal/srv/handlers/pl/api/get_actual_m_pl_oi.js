const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_br = require('../../function/get_br');

module.exports = (srv) => {
    srv.on('get_actual_m_pl_oi', async (req) => {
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
             * wideview_view [sg&a 집계]
             */
            const sga_view = db.entities('sga').wideview_view;

            //1,2레벨 검색시 사용할 자회사 데이터
            const sc_pl_view = db.entities('sc').pl_wideview_view;
            const sc_view = db.entities('sc').wideview_view;

            /**
             * common_org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;

            const dt_view = db.entities('pl').wideview_dt_view;
            const non_mm_view = db.entities('pl').wideview_non_mm_view;
            //org_tp:account, hybrid일 경우 사용
            const account_dt_view = db.entities('pl').wideview_account_dt_view;
            const account_non_mm_view = db.entities('pl').wideview_account_non_mm_view;
            // =================================================================================
    
            // function 입력 파라미터
            const { year, month, org_id, org_tp, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month }} };
            }

            // QUERY 공통 파라미터 선언
            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_margin_column = [];
            const a_sga_column = [];
            const a_sc_sga_column = [];
            for (let i = 1; i <= Number(month); i++) {
                a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
                a_sga_column.push(`ifnull(sum(labor_m${i}_amt), 0)+ifnull(sum(exp_m${i}_amt), 0)+ifnull(sum(iv_m${i}_amt), 0)`)
                a_sc_sga_column.push(`ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(labor_m${i}_amt),0)`)
            };

            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const s_sga_column = "(" + a_sga_column.join(' + ') + ') as sga_amount_sum';
            const s_sc_sga_column = "(" + a_sc_sga_column.join(' + ') + ') as sga_amount_sum';

            //pl 검색 조건
            const pl_col_list = ['year', 'lv3_ccorg_cd', s_sale_column, s_margin_column];
            const pl_where_conditions = date_where;
            const pl_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            /**
             * SG&A 조회용 컬럼
             * is_total_cc false = 사업 / true = 전사
             */
            const sga_col_list = ['year', 'is_total_cc', 'lv3_ccorg_cd', s_sga_column];
            const sga_where_conditions = date_where;
            const sga_groupBy_cols = ['year', 'is_total_cc', 'lv3_ccorg_cd'];

            //dt 검색 조건
            const dt_pl_col_list = ['year', s_sale_column];
            const dt_pl_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const dt_pl_groupBy_cols = ['year'];

            //nonmm 검색 조건
            const non_mm_col_list = ['year', s_sale_column];
            const non_mm_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const non_mm_groupBy_cols = ['year'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) {return '조직 조회 실패';}

            // 조직 정보
            const org_col_nm = orgInfo.org_level+'_id';

            //최종 검색 조건
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { [org_col_nm]: org_id, and:{...pl_where_conditions} };
            const pl_groupBy = pl_groupBy_cols;

            const sga_column = sga_col_list;
            const sga_where = org_col_nm === 'lv1_id' ? sga_where_conditions : { [org_col_nm]: org_id, and:{...sga_where_conditions} };
            const sga_groupBy = sga_groupBy_cols;

            const dt_pl_column = dt_pl_col_list;
            const dt_pl_where = org_col_nm === 'lv1_id' ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_col_nm]: org_id };
            const dt_pl_groupBy = dt_pl_groupBy_cols;

            const non_mm_column = non_mm_col_list;
            const non_mm_where = org_col_nm === 'lv1_id' ? non_mm_where_conditions : { ...non_mm_where_conditions, [org_col_nm]: org_id };
            const non_mm_groupBy = non_mm_groupBy_cols;

            //view 선택
            let pl_view_select, dt_view_select, nonmm_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account'){
                pl_view_select = account_pl_view;
                dt_view_select = account_dt_view;
                nonmm_view_select = account_non_mm_view;
            }else{
                pl_view_select = pl_view;
                dt_view_select = dt_view;
                nonmm_view_select = non_mm_view;
            }
            // DB 쿼리 실행 (병렬)
            const [query, sga_query, dt_pl_data, non_mm, br_data] = await Promise.all([
                // PL 실적, 목표 조회
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(dt_view_select).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                SELECT.from(nonmm_view_select).columns(non_mm_column).where(non_mm_where).groupBy(...non_mm_groupBy),
                get_br(req, orgInfo, 'actual')
            ]);

            //1,2레벨 검색시 사용할 자회사 데이터
            let sc_pl_query, sc_query;
            if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id'){
                [sc_pl_query, sc_query] = await Promise.all([
                    SELECT.from(sc_pl_view).columns(['year', s_sale_column, s_margin_column]).where(date_where).groupBy('year'),
                    SELECT.from(sc_view).columns(['year', s_sc_sga_column]).where(date_where).groupBy('year')//사업 sga에 포함
                ]);
            };

            // 데이터 없을 시 빈배열 반환
            if(!query.length && !dt_pl_data.length && !sga_query.length && !non_mm.length){
                if((org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id') && !sc_pl_query.length && !sc_query.length){
                    return [];
                }else if (org_col_nm !== 'lv1_id' && org_col_nm !== 'lv2_id'){
                    return [];
                };
            }

            //데이터 1차 선별
            const a_pl_filtered_curr_y_row = query.filter(o => o.year === year),
                a_pl_filtered_last_y_row = query.filter(o => o.year === last_year),
                a_pl_rohc_filtered_curr_y_row = query.filter(o => o.year === year && o.lv3_ccorg_cd !== "610000"),
                a_pl_rohc_filtered_last_y_row = query.filter(o => o.year === last_year && o.lv3_ccorg_cd !== "610000"),
                a_sga_filtered_curr_y_row = sga_query.filter(o => o.year === year && o.is_total_cc === false),
                a_sga_filtered_last_y_row = sga_query.filter(o => o.year === last_year && o.is_total_cc === false),
                a_sga_exp_filtered_curr_y_row = sga_query.filter(o => o.year === year && o.is_total_cc === true),
                a_sga_exp_filtered_last_y_row = sga_query.filter(o => o.year === last_year && o.is_total_cc === true),
                a_sga_rohc_filtered_curr_y_row = sga_query.filter(o => o.year === year && o.is_total_cc === false && o.lv3_ccorg_cd !== "610000"),
                a_sga_rohc_filtered_last_y_row = sga_query.filter(o => o.year === last_year && o.is_total_cc === false && o.lv3_ccorg_cd !== "610000") 

            //1,2레벨 검색시 사용할 자회사 데이터
            if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id'){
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

            //데이터 선별 및 가공
            const pl_curr_y_row = { sale_amount_sum: a_pl_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sale_amount_sum, 0), margin_amount_sum: a_pl_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0) },
                pl_last_y_row = { sale_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sale_amount_sum, 0), margin_amount_sum: a_pl_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0) },
                pl_rohc_curr_y_row = { margin_amount_sum: a_pl_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                pl_rohc_last_y_row = { margin_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                sga_curr_y_row = { sga_amount_sum: a_sga_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0)},
                sga_last_y_row = { sga_amount_sum: a_sga_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0)},
                sga_exp_curr_y_row = { sga_amount_sum: a_sga_exp_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0)},
                sga_exp_last_y_row = { sga_amount_sum: a_sga_exp_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0)},
                sga_rohc_curr_y_row = { sga_amount_sum: a_sga_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0) },
                sga_rohc_last_y_row = { sga_amount_sum: a_sga_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0) },
                dt_pl_curr_y_row = dt_pl_data.find(o => o.year === year),
                dt_pl_last_y_row = dt_pl_data.find(o => o.year === last_year),
                curr_non_mm = non_mm.find(a => a.year === year),
                last_non_mm = non_mm.find(a => a.year === last_year)

            const curr_margin_rate = (pl_curr_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0: (pl_curr_y_row?.["margin_amount_sum"] ?? 0) / (pl_curr_y_row?.["sale_amount_sum"] ?? 0);
            const last_margin_rate = (pl_last_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0: (pl_last_y_row?.["margin_amount_sum"] ?? 0) / (pl_last_y_row?.["sale_amount_sum"] ?? 0);
            const curr_rohc = (br_data[0]?.M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_curr_y_row?.["sga_amount_sum"] ?? 0)) / br_data[0].M_ROHC_LABOR : 0;
            const last_rohc = (br_data[0]?.LAST_M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_last_y_row?.["sga_amount_sum"] ?? 0)) / br_data[0].LAST_M_ROHC_LABOR : 0;
            const curr_contribution = (pl_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_curr_y_row?.["sga_amount_sum"] ?? 0);
            const last_contribution = (pl_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_last_y_row?.["sga_amount_sum"] ?? 0);
            let sga, sga_yoy;
            if(orgInfo.org_level === 'lv1'){
                sga = sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0;
                sga_yoy = (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0) === 0 ? 0 : (((sga_exp_curr_y_row?.["sga_amount_sum"] ?? 0) - (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0)) / (sga_exp_last_y_row?.["sga_amount_sum"] ?? 0));
            }else{
                sga = sga_curr_y_row?.["sga_amount_sum"] ?? 0;
                sga_yoy = (sga_last_y_row?.["sga_amount_sum"] ?? 0) === 0 ? 0 : (((sga_curr_y_row?.["sga_amount_sum"] ?? 0) - (sga_last_y_row?.["sga_amount_sum"] ?? 0)) / (sga_last_y_row?.["sga_amount_sum"] ?? 0));
            };
            
            //전사 부문에서만 profit, profit-yoy 사용
            const temp_data =
            {
                "sale": Math.round((pl_curr_y_row?.["sale_amount_sum"] ?? 0)/100000000),
                "sale_yoy": parseFloat(((pl_last_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0 : (((pl_curr_y_row?.["sale_amount_sum"] ?? 0) - (pl_last_y_row?.["sale_amount_sum"] ?? 0)) / (pl_last_y_row?.["sale_amount_sum"] ?? 0)) * 100).toFixed(1)),
                "margin": Math.round((pl_curr_y_row?.["margin_amount_sum"] ?? 0)/100000000),
                "margin_yoy": parseFloat(((pl_last_y_row?.["margin_amount_sum"] ?? 0) === 0 ? 0 : (((pl_curr_y_row?.["margin_amount_sum"] ?? 0) - (pl_last_y_row?.["margin_amount_sum"] ?? 0)) / (pl_last_y_row?.["margin_amount_sum"] ?? 0)) * 100).toFixed(1)),
                "margin_rate": parseFloat((curr_margin_rate * 100).toFixed(2)),
                "margin_rate_yoy": parseFloat(((last_margin_rate) === 0 ? 0 : ((curr_margin_rate - last_margin_rate) / last_margin_rate )* 100).toFixed(1)),
                "sga": Math.round(sga/100000000),
                "sga_yoy": parseFloat((sga_yoy * 100).toFixed(1)),
                "contribytion": Math.round((curr_contribution)/100000000),
                "contribytion_yoy": parseFloat((last_contribution === 0 ? 0 : ((curr_contribution - last_contribution) / last_contribution)*100).toFixed(1)),
                "dt": Math.round((dt_pl_curr_y_row?.['sale_amount_sum'] ?? 0)/100000000),
                "dt_yoy": parseFloat(((dt_pl_last_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0 : (((dt_pl_curr_y_row?.["sale_amount_sum"] ?? 0) - (dt_pl_last_y_row?.["sale_amount_sum"] ?? 0)) / (dt_pl_last_y_row?.["sale_amount_sum"] ?? 0)) * 100).toFixed(1)),
                "offshoring": 0,
                "offshoring_yoy": 0,
                "nonMM": Math.round((curr_non_mm?.sale_amount_sum ?? 0)/100000000),
                "nonMM_yoy": parseFloat(((last_non_mm?.sale_amount_sum ?? 0) === 0 ? 0 : (((curr_non_mm?.sale_amount_sum ?? 0) - (last_non_mm?.sale_amount_sum ?? 0)) / (last_non_mm?.sale_amount_sum ?? 0)) * 100).toFixed(1)),
                "br": parseFloat(((br_data[0]?.MM_M_SECURED ?? 0)*100).toFixed(2)),
                "br_yoy": parseFloat(((br_data[0]?.MM_M_LAST_SECURED ?? 0) === 0 ? 0 : (((br_data[0]?.MM_M_SECURED ?? 0) - (br_data[0]?.MM_M_LAST_SECURED ?? 0)) / (br_data[0]?.MM_M_LAST_SECURED ?? 0)) * 100).toFixed(1)),
                "rohc": parseFloat((curr_rohc).toFixed(2)),
                "rohc_yoy": parseFloat(last_rohc) === 0 ? 0 : parseFloat((curr_rohc === 0 ? 0 : ((curr_rohc - last_rohc) / last_rohc) * 100).toFixed(1)),
                "profit": Math.round((curr_contribution - (sga_exp_curr_y_row?.sga_amount_sum ?? 0))/100000000), 
                "profit_yoy": parseFloat(((last_contribution - (sga_exp_last_y_row?.sga_amount_sum ?? 0)) === 0 ? 0 : (((curr_contribution - (sga_exp_curr_y_row?.sga_amount_sum ?? 0)) - ((last_contribution - (sga_exp_last_y_row?.sga_amount_sum ?? 0)))) / (last_contribution - (sga_exp_last_y_row?.sga_amount_sum ?? 0)))*100).toFixed(1)),
                "profit_rate": parseFloat(((pl_curr_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0 : ((curr_contribution - (sga_exp_curr_y_row?.sga_amount_sum ?? 0)) / (pl_curr_y_row?.["sale_amount_sum"] ?? 0)) *100).toFixed(2)), 
                "profit_rate_yoy": parseFloat(((pl_last_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0 : (((pl_curr_y_row?.["sale_amount_sum"] ?? 0) === 0 ? 0 : (((curr_contribution - (sga_exp_curr_y_row?.sga_amount_sum ?? 0)) / (pl_curr_y_row?.["sale_amount_sum"] ?? 0)) *100) - (((last_contribution - (sga_exp_last_y_row?.sga_amount_sum ?? 0)) / (pl_last_y_row?.["sale_amount_sum"] ?? 0)) *100)) / (((last_contribution - (sga_exp_last_y_row?.sga_amount_sum ?? 0)) / (pl_last_y_row?.["sale_amount_sum"] ?? 0)) *100)) *100).toFixed(1))
            };
            oResult.push(temp_data);

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};