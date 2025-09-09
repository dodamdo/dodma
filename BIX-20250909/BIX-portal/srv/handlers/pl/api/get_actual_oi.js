const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const get_br = require('../../function/get_br');

module.exports = (srv) => {
    srv.on('get_actual_oi', async (req) => {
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
             * pl.wideview_org_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_org_view;
            const dt_view = db.entities('pl').wideview_dt_view;
            const non_mm_view = db.entities('pl').wideview_non_mm_view;

            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;
            const account_dt_view = db.entities('pl').wideview_account_dt_view;
            const account_nonmm_view = db.entities('pl').wideview_account_non_mm_view;

            /**
             * sga.wideview_view [sg&a 집계]
             * [부문/본부/팀 + 년,month_amt,금액] 프로젝트 판관비 집계 뷰
             */
            const sga_view = db.entities('sga').wideview_view;

            //1,2레벨 검색시 사용할 자회사 데이터
            const sc_pl_view = db.entities('sc').pl_wideview_view;
            const sc_view = db.entities('sc').wideview_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month}} };
            }

            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_sale_total_column = [];
            const a_margin_column = [];
            const a_margin_total_column = [];
            const a_sga_column = [];
            const a_sga_total_column = [];
            const a_rsp_total_amt_ym = [];
            const a_sc_sga_column = [];
            const a_sc_sga_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`ifnull(sum(sale_m${i}_amt),0)`)
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt),0)`)
                    a_sga_column.push(`ifnull(sum(labor_m${i}_amt),0)+ifnull(sum(exp_m${i}_amt),0)+ifnull(sum(iv_m${i}_amt),0)`)
                    a_rsp_total_amt_ym.push(`ifnull(sum(total_m${i}_amt),0)`)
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
            const pl_col_list = ['year', 'lv3_ccorg_cd', s_margin_column, s_margin_total_column];
            const pl_where_conditions = date_where;
            const pl_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            // nonmm 검색 조건
            const non_mm_col_list = ['year', s_sale_column, s_sale_total_column];
            const non_mm_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const non_mm_groupBy_cols = ['year'];

            // dt 검색 조건
            const dt_pl_col_list = ['year', s_sale_column, s_sale_total_column];
            const dt_pl_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const dt_pl_groupBy_cols = ['year'];

            // sga 검색 조건
            const sga_col_list = ['year', 'lv3_ccorg_cd', s_sga_column, s_sga_total_column];
            const sga_where_conditions = { 'is_total_cc': { in: [false, null] }, and:{...date_where} };
            const sga_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo){return '조직 조회 실패';}

            // 조직 정보
            const org_level = orgInfo.org_level+'_ccorg_cd';
            const org_ccorg_cd = orgInfo.org_ccorg_cd;

            const pl_column = pl_col_list;
            const pl_where = org_level.includes('lv1') ? pl_where_conditions : { [org_level]: org_ccorg_cd, and:{...pl_where_conditions} };
            const pl_groupBy = pl_groupBy_cols;

            const non_mm_column = non_mm_col_list;
            const non_mm_where = org_level.includes('lv1') ? non_mm_where_conditions : { ...non_mm_where_conditions, [org_level]: org_ccorg_cd };
            const non_mm_groupBy = non_mm_groupBy_cols;

            const dt_pl_column = dt_pl_col_list;
            const dt_pl_where = org_level.includes('lv1') ? dt_pl_where_conditions : { ...dt_pl_where_conditions, [org_level]: org_ccorg_cd };
            const dt_pl_groupBy = dt_pl_groupBy_cols;

            const sga_column = sga_col_list;
            const sga_where = org_level.includes('lv1') ? sga_where_conditions : { ...sga_where_conditions, [org_level]: org_ccorg_cd };
            const sga_groupBy = sga_groupBy_cols;

            // view 선택
            let pl_view_select;
            let dt_view_select;
            let nonmm_view_select;
            if((org_level !== 'lv1_ccorg_cd' || org_level !== 'lv2_ccorg_cd') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
                dt_view_select = account_dt_view;
                nonmm_view_select = account_nonmm_view;
            }else{
                pl_view_select = pl_view;
                dt_view_select = dt_view;
                nonmm_view_select = non_mm_view;
            }

            // DB 쿼리 실행 (병렬)
            const [target_data, pl_data, non_mm, sga_data, dt_pl_data, br_base_data] = await Promise.all([
                get_org_target(req,year,['B01','B02','B04','A06','A05','A04','C04'],'org'),
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(nonmm_view_select).columns(non_mm_column).where(non_mm_where).groupBy(...non_mm_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(dt_view_select).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                get_br(req, orgInfo, 'actual')
            ]);

            //1,2레벨 검색시 사용할 자회사 데이터
            let sc_pl_query, sc_query;
            if(org_level === 'lv1_ccorg_cd' || org_level === 'lv2_ccorg_cd'){
                [sc_pl_query, sc_query] = await Promise.all([
                    SELECT.from(sc_pl_view).columns(['year', s_margin_column, s_margin_total_column]).where(date_where).groupBy('year'),
                    SELECT.from(sc_view).columns(['year', s_sc_sga_column, s_sc_sga_total_column]).where(date_where).groupBy('year')//사업 sga에 포함
                ]);
            };

            const a_pl_rohc_filtered_curr_y_row = pl_data.filter(o => o.year === year && o.lv3_ccorg_cd !== "610000"),
                a_pl_rohc_filtered_last_y_row = pl_data.filter(o => o.year === last_year && o.lv3_ccorg_cd !== "610000"),
                a_sga_rohc_filtered_curr_y_row = sga_data.filter(o => o.year === year && o.lv3_ccorg_cd !== "610000"),
                a_sga_rohc_filtered_last_y_row = sga_data.filter(o => o.year === last_year && o.lv3_ccorg_cd !== "610000")

            const pl_rohc_curr_y_row = { margin_amount_sum: a_pl_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                pl_rohc_last_y_row = { margin_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_amount_sum, 0), margin_total_amount_sum: a_pl_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.margin_total_amount_sum, 0) },
                sga_rohc_curr_y_row = { sga_amount_sum: a_sga_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0), sga_total_amount_sum: a_sga_rohc_filtered_curr_y_row.reduce((iSum, oData) => iSum += oData.sga_total_amount_sum, 0) },
                sga_rohc_last_y_row = { sga_amount_sum: a_sga_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_amount_sum, 0), sga_total_amount_sum: a_sga_rohc_filtered_last_y_row.reduce((iSum, oData) => iSum += oData.sga_total_amount_sum, 0) },
                dt_pl_curr_y_row = dt_pl_data.find(o => o.year === year),
                dt_pl_last_y_row = dt_pl_data.find(o => o.year === last_year),
                curr_target = target_data.find(a => a.org_ccorg_cd === org_ccorg_cd),
                curr_non_mm = non_mm.find(a => a.year === year),
                last_non_mm = non_mm.find(a => a.year === last_year)

            // 1,2레벨 검색시 사용할 자회사 데이터
            if(org_level === 'lv1_ccorg_cd' || org_level === 'lv2_ccorg_cd'){
                const sc_pl_curr_y_row = sc_pl_query.find(o => o.year === year);
                const sc_pl_last_y_row = sc_pl_query.find(o => o.year === last_year);
                const sc_sga_curr_y_row = sc_query.find(o => o.year === year);
                const sc_sga_last_y_row = sc_query.find(o => o.year === last_year);

                if(sc_pl_curr_y_row){
                    pl_rohc_curr_y_row.margin_amount_sum = (pl_rohc_curr_y_row.margin_amount_sum || 0) + (sc_pl_curr_y_row?.margin_amount_sum ?? 0);
                    pl_rohc_curr_y_row.margin_total_amount_sum = (pl_rohc_curr_y_row.margin_total_amount_sum || 0) + (sc_pl_curr_y_row?.margin_total_amount_sum ?? 0);
                };

                if(sc_pl_last_y_row){
                    pl_rohc_last_y_row.margin_amount_sum = (pl_rohc_last_y_row.margin_amount_sum || 0) + (sc_pl_last_y_row?.margin_amount_sum ?? 0);
                    pl_rohc_last_y_row.margin_total_amount_sum = (pl_rohc_last_y_row.margin_total_amount_sum || 0) + (sc_pl_last_y_row?.margin_total_amount_sum ?? 0);
                };

                if(sc_sga_curr_y_row){
                    sga_rohc_curr_y_row.sga_amount_sum = (sga_rohc_curr_y_row.sga_amount_sum || 0) + (sc_sga_curr_y_row?.sc_sga_amount_sum ?? 0);
                    sga_rohc_curr_y_row.sga_total_amount_sum = (sga_rohc_curr_y_row.sga_total_amount_sum || 0) + (sc_sga_curr_y_row?.sc_sga_total_amount_sum ?? 0);
                };

                if(sc_sga_last_y_row){
                    sga_rohc_last_y_row.sga_amount_sum = (sga_rohc_last_y_row.sga_amount_sum || 0) + (sc_sga_last_y_row?.sc_sga_amount_sum ?? 0);
                    sga_rohc_last_y_row.sga_total_amount_sum = (sga_rohc_last_y_row.sga_total_amount_sum || 0) + (sc_sga_last_y_row?.sc_sga_total_amount_sum ?? 0);
                };
            };

            // DT매출
            const sale_data =
            {
                "display_order": 1,
                "type": "DT 매출",
                "target_curr_y_value": curr_target?.target_dt_sale ?? 0,
                "actual_curr_ym_value": dt_pl_curr_y_row?.['sale_amount_sum'] ?? 0,
                "actual_last_ym_value": dt_pl_last_y_row?.['sale_amount_sum'] ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_dt_sale ?? 0) !== 0 ? (dt_pl_curr_y_row?.["sale_amount_sum"] ?? 0) / (curr_target?.target_dt_sale * 100000000) : 0,
                "actual_last_ym_rate": (dt_pl_last_y_row?.sale_total_amount_sum ?? 0) !== 0 ? (dt_pl_last_y_row?.sale_amount_sum ?? 0) / (dt_pl_last_y_row?.sale_total_amount_sum ?? 0) : 0 // 작년1~마감월 dt매출 / 작년1~12 dt매출
            };
            oResult.push(sale_data);

            // Offshoring = 조직별 월별 AGS외주비(OI_WIDEVIEW) * 환산효과
            const o_offshoring =
            {
                "display_order": 2,
                "type": "Offshoring",
                "target_curr_y_value": 0,
                "actual_curr_ym_value":0,
                "actual_last_ym_value":0,
                "actual_curr_ym_rate":0,
                "actual_last_ym_rate":0,
            };
            oResult.push(o_offshoring);

            // Non-MM
            const non_mm_data =
            {
                "display_order": 3,
                "type": "Non-MM",
                "target_curr_y_value": curr_target?.target_non_mm ?? 0,
                "actual_curr_ym_value": curr_non_mm?.sale_amount_sum ?? 0,
                "actual_last_ym_value": last_non_mm?.sale_amount_sum ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_non_mm ?? 0) === 0 ? 0 : ((curr_non_mm?.sale_amount_sum ?? 0) / 100000000) / curr_target.target_non_mm,
                "actual_last_ym_rate": (last_non_mm?.sale_total_amount_sum ?? 0) === 0 ? 0 : (last_non_mm?.sale_amount_sum ?? 0)/ last_non_mm.sale_total_amount_sum
            };
            oResult.push(non_mm_data);

            // BR = 조직별 월별 빌링인건비 / 총인건비
            const br_data =
            {
                "display_order": 4,
                "type": "BR",
                "target_curr_y_value": (curr_target?.target_br_mm ?? 0) / 100,
                "actual_curr_ym_value": br_base_data[0]?.MM_M_SECURED ?? 0,
                "actual_last_ym_value": br_base_data[0]?.MM_M_LAST_SECURED ?? 0,
                "actual_curr_ym_rate": (curr_target?.target_br_mm ?? 0) === 0 ? 0 : (br_base_data[0]?.MM_M_SECURED ?? 0)/(curr_target.target_br_mm/100),
                "actual_last_ym_rate": (br_base_data[0]?.MM_LAST_SECURED ?? 0) === 0 ? 0 : (br_base_data[0]?.MM_M_LAST_SECURED ?? 0)/(br_base_data[0]?.MM_LAST_SECURED ?? 0),
            };
            oResult.push(br_data);

            // RoHC = 조직별 월별 공헌이익 / 총인건비
            const last_target_rohc = (br_base_data[0]?.LAST_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_last_y_row?.["sga_amount_sum"] ?? 0)) / br_base_data[0].LAST_ROHC_LABOR : 0;
            const rohc_data =
            {
                "display_order": 5,
                "type": "RoHC",
                "target_curr_y_value": (curr_target?.target_rohc ?? 0),
                "actual_curr_ym_value": (br_base_data[0]?.M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_curr_y_row?.["sga_amount_sum"] ?? 0)) / br_base_data[0].M_ROHC_LABOR : 0,
                "actual_last_ym_value": (br_base_data[0]?.LAST_M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_last_y_row?.["sga_amount_sum"] ?? 0)) / br_base_data[0].LAST_M_ROHC_LABOR : 0,
                "actual_curr_ym_rate": (curr_target?.target_rohc ?? 0) !== 0 ? ((br_base_data[0]?.M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_curr_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_curr_y_row?.["sga_amount_sum"] ?? 0)) / br_base_data[0].M_ROHC_LABOR : 0) / (curr_target?.target_rohc ?? 0) : 0,
                "actual_last_ym_rate": last_target_rohc !== 0 ? (br_base_data[0]?.LAST_M_ROHC_LABOR ?? 0) !== 0 ? ((pl_rohc_last_y_row?.["margin_amount_sum"] ?? 0) - (sga_rohc_last_y_row?.["sga_amount_sum"] ?? 0)) / br_base_data[0].LAST_M_ROHC_LABOR : 0 / last_target_rohc : 0
            };

            oResult.push(rohc_data);
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}