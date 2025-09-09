const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const get_br = require('../../function/get_br');

module.exports = (srv) => {
    srv.on('get_forecast_oi', async (req) => {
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
             * pl.wideview_org_view / wideview_account_org_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 조직 기준 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_org_view;
            const pl_account_view = db.entities('pl').wideview_account_org_view;
            /**
             * pl.wideview_dt_view / wideview_account_dt_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 DT매출 기준 집계 뷰
             */
            const dt_org_view = db.entities('pl').wideview_dt_view;
            const dt_account_view = db.entities('pl').wideview_account_dt_view;
            /**
             * pl.wideview_non_mm_view / wideview_account_non_mm_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 Non-mm 기준 집계 뷰
             */
            const non_mm_org_view = db.entities('pl').wideview_non_mm_view;
            const non_mm_account_view = db.entities('pl').wideview_account_non_mm_view;
            /**
             * oi.wideview_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 외주비 집계 뷰
             */
            const oi_view = db.entities('oi').wideview_view;
            /**
             * sga.wideview_view [sg&a 집계]
             * [부문/본부/팀 + 년,month_amt,금액] 프로젝트 판관비 집계 뷰
             */
            const sga_view = db.entities('sga').wideview_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            /**
             * sc.pl_wideview_view / wideview_view
             * 자회사 데이터 view
             */
            const sc_pl_view = db.entities('sc').pl_wideview_view
            const sc_view = db.entities('sc').wideview_view
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const i_month = Number(month);
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            // QUERY 공통 파라미터 선언

            /**
             * 실적 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보 / 추정 마진
             * 조건 - 연도
             */
            const pl_col_list = [
                'year',
                'sum(margin_year_amt) as secured_value',
                'sum(sfdc_margin_year_amt) as not_secured_value',
                '(sum(margin_year_amt)+sum(sfdc_margin_year_amt)) as forecast_value'];
            const pl_where_conditions = { 'lv3_ccorg_cd': {'!=':'610000'}, and: {...date_condition} };
            const pl_groupBy_cols = ['year'];

            /**
             * 외주비 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보 
             * 조건 - 연도
             */
            const oi_col_list = [
                'year',
                `sum(case when source='oi' then ito_month_amt else 0 end) as secured_value`,
                `sum(case when source='sfdc' then ito_month_amt else 0 end) as not_secured_value`
            ]
            const oi_where_conditions = { ...date_condition };
            const oi_groupBy_cols = ['year']

            let i_index = Number(month) === 12? 12 : Number(month)+1
            let a_sc_margin = []
            let a_not_secured_margin = []
            let a_sc_sga = []
            let aForecastSale = [];

            for(let i=12; i>=1; i--){
                if(i >= i_index){
                    a_not_secured_margin.push(`margin_m${i}_amt`)
                    aForecastSale.push(`sale_m${i}_amt`);
                }
                a_sc_margin.push(`margin_m${i}_amt`)
                a_sc_sga.push(`labor_m${i}_amt + exp_m${i}_amt`)
            }
            let s_not_margin = i_month === 12 ? 0 : `(${a_not_secured_margin.join(' + ')})`
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ")
            let s_sc_sga = `sum(${a_sc_sga.join(' + ')}) as secured_value`
            
            /**
             * PL 자회사 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보 / 추정
             * 조건 - 연도, 데이터 속성
             */
            const sc_pl_list = [
                'year',
                `sum(case when src_type = 'D' then ${s_not_margin} else 0 end) as not_secured_value`,
                `sum(case when src_type = 'D' then 0 else (${a_sc_margin.join(' + ')}) end) as secured_value`,
                `ifnull(sum(case when src_type = 'D' then ${s_not_margin} else 0 end),0) + ifnull(sum(case when src_type = 'D' then 0 else (${a_sc_margin.join(' + ')}) end),0) as forecast_value`
            ]

            const sc_pl_where_conditions = {'src_type' : {'!=':'WA'}, and: {...date_condition}}
            const sc_pl_groupBy_cols = ['year']

            /**
             * SGA 자회사 조회용 SELECT 컬럼
             * 연도, 확보
             * 조건 - 연도
             */
            const sc_sga_col_list = ['year', s_sc_sga];
            const sc_sga_where_conditions = { ...date_condition };
            const sc_sga_groupBy_cols = ['year'];
            
            /**
             * Non-mm 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보
             * 조건 - 연도, 데이터 속성, Delivery 구분자
             */
            const non_mm_col_list = [
                'year',
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`
            ];
            const non_mm_where_conditions = { 'is_delivery': true, 'src_type': { '!=': 'WA' }, and: {...date_condition} };
            const non_mm_groupBy_cols = ['year'];

            /**
             * DT 매출 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보
             * 조건 - 연도, 데이터 속성
             */
            const dt_pl_col_list = [
                'year',
                `sum(case when src_type = 'D' then 0 else sale_year_amt end) as secured_sale`,
                `sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end) as not_secured_sale`
            ];
            const dt_pl_where_conditions = { 'src_type': { '!=': 'WA' }, and: {...date_condition} };
            const dt_pl_groupBy_cols = ['year'];

            /**
             * SG&A 조회용 컬럼
             * 확보, 추정
             * 연도, Delivery 구분자, 전사 집계여부
             */
            const sga_col_list = ['year', 'sum(labor_year_amt+exp_year_amt+iv_year_amt) as secured_value', 'sum(labor_year_amt+exp_year_amt+iv_year_amt) as forecast_value'];
            const sga_where_conditions = { 'is_delivery': true, 'is_total_cc': { in: [false, null] }, 'lv3_ccorg_cd': {'!=':'610000'}, and: {...date_condition} };
            const sga_groupBy_cols = ['year'];

            /**
             * +++++ TBD +++++
             * 권한 체크하여 사용자가 조회 가능한 조직인지 판별 후 코드 진행
             */

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','lv3_ccorg_cd','org_tp'])
                .where({ 'org_id': org_id, 'org_tag': req.data?.tag });

            if (!orgInfo) return '조직 조회 실패';
            
            let org_level = orgInfo.org_level
            let org_col_nm = org_level + '_ccorg_cd'
            let org_ccorg_cd = orgInfo.org_ccorg_cd;
            let org_tp = orgInfo.org_tp;
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            
            // 조직 정보에 따른 조회 view 변경
            let pl_view = pl_org_view
            let dt_view = dt_org_view
            let non_mm_view = non_mm_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
                dt_view = dt_account_view
                non_mm_view = non_mm_account_view
            }

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_column = pl_col_list;
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { [org_col_nm]: org_ccorg_cd, and: {...pl_where_conditions} };
            let pl_groupBy = pl_groupBy_cols;

            let oi_column = oi_col_list;
            let oi_where = org_level === 'lv1' ? oi_where_conditions : { [org_col_nm]: org_ccorg_cd, and: {...oi_where_conditions} };
            let oi_groupBy = oi_groupBy_cols;

            let non_mm_column = non_mm_col_list;
            let non_mm_where = org_level === 'lv1' ? non_mm_where_conditions : { [org_col_nm]: org_ccorg_cd, and: {...non_mm_where_conditions} };
            let non_mm_groupBy = non_mm_groupBy_cols;

            let dt_pl_column = dt_pl_col_list;
            let dt_pl_where = org_level === 'lv1' ? dt_pl_where_conditions : { [org_col_nm]: org_ccorg_cd, and: {...dt_pl_where_conditions} };
            let dt_pl_groupBy = dt_pl_groupBy_cols;

            let sga_column = sga_col_list;
            let sga_where = org_level === 'lv1' ? sga_where_conditions : { [org_col_nm]: org_ccorg_cd, and: {...sga_where_conditions} };
            let sga_groupBy = sga_groupBy_cols;

            /**
             * RSP 조회용 SELECT 컬럼
             * 연도, 확보 / 미확보 / 추정, 총 인건비, 사업기회 총 인건비, 총 평균단가, bun_tp가 B/U/N 인 총 MM, bun_tp가 B인 총 MM, 총 인원
             * 조건 - 연도, Delivery 구분자, 조직정보
             */

            // DB 쿼리 실행 (병렬)
            const [pl_data, non_mm, sga_data, rsp_data, dt_pl_data, oi_data, sc_pl_query, sc_sga_query, target_data] = await Promise.all([
                // PL 실적, 목표 조회
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(non_mm_view).columns(non_mm_column).where(non_mm_where).groupBy(...non_mm_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                get_br(req,orgInfo,'actual'),
                SELECT.from(dt_view).columns(dt_pl_column).where(dt_pl_where).groupBy(...dt_pl_groupBy),
                SELECT.from(oi_view).columns(oi_column).where(oi_where).groupBy(...oi_groupBy),
                SELECT.from(sc_pl_view).columns(sc_pl_list).where(sc_pl_where_conditions).groupBy(...sc_pl_groupBy_cols),
                SELECT.from(sc_view).columns(sc_sga_col_list).where(sc_sga_where_conditions).groupBy(...sc_sga_groupBy_cols),
                get_org_target(req,year,['A05','A06','B01','B02','B04'],'org'), // function에 정의되어있는 핸들러를 통하여 필요한 목표값을 불러옴 [ex) A05 = 'BR (MM)']
            ]);
            
            // 조직 정보에 해당하는 목표값
            let a_curr_target = target_data.find(target => target.org_ccorg_cd === org_ccorg_cd);
            
            // 데이터를 연도별로 구분
            let sga_curr_row = sga_data.find(o => o.year === year),
                pl_curr_row = pl_data.find(o => o.year === year),
                non_mm_curr_row = non_mm.find(o => o.year === year),
                dt_curr_row = dt_pl_data.find(o => o.year === year),
                oi_curr_row = oi_data.find(o => o.year === year),
                sga_last_row = sga_data.find(o => o.year === last_year),
                pl_last_row = pl_data.find(o => o.year === last_year),
                non_mm_last_row = non_mm.find(o => o.year === last_year),
                dt_last_row = dt_pl_data.find(o => o.year === last_year),
                oi_last_row = oi_data.find(o => o.year === last_year),
                sc_pl_curr_y_data = sc_pl_query.find(sc => sc.year === year),
                sc_pl_last_y_data = sc_pl_query.find(sc => sc.year === last_year),
                sc_sga_curr_y_data = sc_sga_query.find(sc => sc.year === year),
                sc_sga_last_y_data = sc_sga_query.find(sc => sc.year === last_year),
                rsp_row = rsp_data[0]

            // 전년도 추정값
            let i_sga_last_forecast = sga_last_row?.forecast_value ?? 0,
                i_pl_last_forecast = pl_last_row?.forecast_value ?? 0,
                i_non_mm_last_forecast = (non_mm_last_row?.secured_sale ?? 0) + (non_mm_last_row?.not_secured_sale ?? 0),
                i_dt_last_forecast = (dt_last_row?.secured_sale ?? 0) + (dt_last_row?.not_secured_sale ?? 0),
                i_oi_last_forecast = (oi_last_row?.secured_value ?? 0) + (oi_last_row?.not_secured_value ?? 0)
            
            // 1,2 레벨일 경우 자회사 데이터 추가를 위해서 데이터 정의
            let i_sga_curr_forecast = sga_curr_row?.forecast_value ?? 0,
                i_sga_curr_secured = sga_curr_row?.secured_value ?? 0,
                i_pl_curr_forecast = pl_curr_row?.forecast_value ?? 0,
                i_pl_curr_secured = pl_curr_row?.secured_value ?? 0,
                i_pl_curr_not_secured = pl_curr_row?.not_secured_value ?? 0
            
            // 1,2레벨일때 자회사 데이터 추가
            if(['lv1','lv2'].includes(org_level)){
                i_pl_curr_forecast += (sc_pl_curr_y_data?.forecast_value ?? 0)
                i_pl_curr_secured += (sc_pl_curr_y_data?.secured_value ?? 0)
                i_pl_curr_not_secured += (sc_pl_curr_y_data?.not_secured_value ?? 0)
                i_pl_last_forecast += (sc_pl_last_y_data?.forecast_value ?? 0)
                
                i_sga_curr_forecast += (sc_sga_curr_y_data?.secured_value ?? 0)
                i_sga_curr_secured += (sc_sga_curr_y_data?.secured_value ?? 0)
                i_sga_last_forecast += (sc_sga_last_y_data?.secured_value ?? 0)
            }

            // DT매출 = 조직별 월별 매출 중 DT Tagging 대상만 집계 (DT Tagging -> PL_WIDEVIEW 테이블에서 prj_tp_nm이 DT로 시작하는 데이터)
            const dt_sale_data =
            {
                "display_order": 1,
                "type": "DT 매출",
                "forecast_value": (dt_curr_row?.['secured_sale'] ?? 0) + (dt_curr_row?.['not_secured_sale'] ?? 0),
                "secured_value": dt_curr_row?.['secured_sale'] ?? 0,
                "not_secured_value": dt_curr_row?.['not_secured_sale'] ?? 0,
                "plan_ratio": ((dt_curr_row?.['secured_sale'] ?? 0) + (dt_curr_row?.['not_secured_sale'] ?? 0)) - ((a_curr_target?.['target_dt_sale'] ?? 0) * 100000000),
                "yoy": ((dt_curr_row?.['secured_sale'] ?? 0) + (dt_curr_row?.['not_secured_sale'] ?? 0)) - i_dt_last_forecast
            };
            oResult.push(dt_sale_data);

            // Offshoring = 조직별 월별 AGS외주비(OI_WIDEVIEW) * 환산효과
            const o_offshoring =
            {
                "display_order": 2,
                "type": "Offshoring",
                "forecast_value":0,
                "secured_value":0,
                "not_secured_value":0,
                "plan_ratio":0,
                "yoy":0,
                // "forecast_value": (oi_curr_row?.secured_value ?? 0) + (oi_curr_row?.not_secured_value ?? 0),
                // "secured_value": oi_curr_row?.secured_value ?? 0,
                // "not_secured_value": oi_curr_row?.not_secured_value ?? 0,
                // "plan_ratio": ((oi_curr_row?.secured_value ?? 0) + (oi_curr_row?.not_secured_value ?? 0)) - ((a_curr_target?.['target_offshoring'] ?? 0) * 100000000),
                // "yoy": ((oi_curr_row?.secured_value ?? 0) + (oi_curr_row?.not_secured_value ?? 0)) - i_oi_last_forecast
            };
            oResult.push(o_offshoring);

            // Non-MM = 조직별 월별 매출 중 Non-MM Tagging 대상만 집계 (Non-MM Tagging 대상 기준?)
            const non_mm_data =
            {
                "display_order": 3,
                "type": "Non-MM",
                "forecast_value": (non_mm_curr_row?.['secured_sale'] ?? 0) + (non_mm_curr_row?.['not_secured_sale'] ?? 0),
                "secured_value": non_mm_curr_row?.['secured_sale'] ?? 0,
                "not_secured_value": non_mm_curr_row?.['not_secured_sale'] ?? 0,
                "plan_ratio": ((non_mm_curr_row?.['secured_sale'] ?? 0) + (non_mm_curr_row?.['not_secured_sale'] ?? 0)) - ((a_curr_target?.['target_non_mm'] ?? 0) * 100000000),
                "yoy": ((non_mm_curr_row?.['secured_sale'] ?? 0) + (non_mm_curr_row?.['not_secured_sale'] ?? 0)) - i_non_mm_last_forecast
            };
            oResult.push(non_mm_data);

            // BR = 조직별 월별 빌링인건비 / 총인건비
            const br_data =
            {
                "display_order": 4,
                "type": "BR",
                "forecast_value": rsp_row?.MM_FORECAST??0,
                "secured_value": rsp_row?.MM_SECURED??0,
                "not_secured_value": rsp_row?.MM_NOT_SECURED??0,
                "plan_ratio": (rsp_row?.MM_FORECAST??0) - ((a_curr_target?.['target_br_mm'] ?? 0) / 100),
                "yoy": (rsp_row?.MM_FORECAST??0) - (rsp_row?.MM_LAST_FORECAST??0)
            };
            oResult.push(br_data);

            // RoHC = 조직별 월별 공헌이익 / 총인건비
            const rohc_data =
            {
                "display_order": 5,
                "type": "RoHC",
                "forecast_value": (rsp_row?.ROHC_LABOR??0) === 0 ? 0 : ((i_pl_curr_forecast) - (i_sga_curr_forecast)) / rsp_row.ROHC_LABOR,
                "secured_value": (rsp_row?.ROHC_LABOR??0) === 0 ? 0 : ((i_pl_curr_secured) - (i_sga_curr_secured)) / rsp_row.ROHC_LABOR,
                "not_secured_value": (rsp_row?.ROHC_LABOR??0) === 0 ? 0 : ((sga_curr_row?.not_secured_value ?? 0) - (pl_curr_row?.not_secured_value ?? 0)) / rsp_row.ROHC_LABOR,
                "plan_ratio": ((rsp_row?.ROHC_LABOR??0) === 0 ? 0 : ((i_pl_curr_forecast) - (i_sga_curr_forecast)) / rsp_row.ROHC_LABOR) - (a_curr_target?.['target_rohc'] ?? 0),
                "yoy": ((rsp_row?.ROHC_LABOR??0) === 0 ? 0 : ((i_pl_curr_forecast) - (i_sga_curr_forecast)) / rsp_row.ROHC_LABOR) - ((rsp_row?.LAST_ROHC_LABOR??0) === 0 ? 0 : (i_pl_last_forecast - i_sga_last_forecast) / rsp_row.LAST_ROHC_LABOR)
            };
            
            oResult.push(rohc_data);

            return oResult;
    } catch(error) { 
        console.error(error); 
        return {code:error.code, message:error.message, isError: true} 
    } 

    });
}