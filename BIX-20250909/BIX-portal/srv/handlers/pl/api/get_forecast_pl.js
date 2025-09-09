const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');

module.exports = (srv) => {
    srv.on('get_forecast_pl', async (req) => {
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
            const pl_org_view = db.entities('pl').wideview_org_view;
            const pl_account_view = db.entities('pl').wideview_account_org_view;
            /**
             * sga_wideview_view [sg&a 집계]
             */
            const sga_view = db.entities('sga').wideview_view;
            /**
             * common_org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;

            /**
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
            let i_index = i_month === 12 ? 12 : i_month + 1

            let a_sc_sale = []
            let a_sc_margin = []
            let a_not_secured_sale = []
            let a_not_secured_margin = []
            let a_sc_sga = []

            for(let i=12; i>=1; i--){
                if(i >= i_index){
                    a_not_secured_sale.push(`sale_m${i}_amt`)
                    a_not_secured_margin.push(`margin_m${i}_amt`)
                }
                a_sc_sale.push(`sale_m${i}_amt`)
                a_sc_margin.push(`margin_m${i}_amt`)
                a_sc_sga.push(`labor_m${i}_amt + exp_m${i}_amt`)
            }

            // 12월일 경우 미확보값 0으로 셋팅
            let s_not_sale = i_month === 12 ? 0 : `(${a_not_secured_sale.join(' + ')})`
            let s_not_margin = i_month === 12 ? 0 : `(${a_not_secured_margin.join(' + ')})`
            let s_sc_sga = `sum(${a_sc_sga.join(' + ')}) as secured_value`

            /**
             * 자회사 조회용 SELECT 컬럼
             * 연도, 확보/미확보/추정 매출, 마진
             * 연, src_type != 'WA' 조건 
             */
            const sc_pl_list = [
                'year',
                `sum(case when src_type = 'D' then ${s_not_sale} else 0 end) as not_secured_sale`,
                `sum(case when src_type = 'D' then ${s_not_margin} else 0 end) as not_secured_margin`,
                `sum(case when src_type = 'D' then 0 else (${a_sc_sale.join(' + ')}) end) as secured_sale`,
                `sum(case when src_type = 'D' then 0 else (${a_sc_margin.join(' + ')}) end) as secured_margin`,
                `ifnull(sum(case when src_type = 'D' then ${s_not_sale} else 0 end),0) + ifnull(sum(case when src_type = 'D' then 0 else (${a_sc_sale.join(' + ')}) end),0) as forecast_sale`,
                `ifnull(sum(case when src_type = 'D' then ${s_not_margin} else 0 end),0) + ifnull(sum(case when src_type = 'D' then 0 else (${a_sc_margin.join(' + ')}) end),0) as forecast_margin`,
            ]
            const sc_pl_where_conditions = {'src_type' : {'!=':'WA'}, and: {...date_condition}}
            const sc_pl_groupBy_cols = ['year']

            const sc_sga_col_list = ['year', s_sc_sga];
            const sc_sga_where_conditions = { ...date_condition };
            const sc_sga_groupBy_cols = ['year'];

            /**
             * 실적 조회용 SELECT 컬럼
             * 연도, 확보/미확보/추정 매출, 마진
             * 연 조건
             */
            const pl_col_list = [
                'year',
                'sum(sale_year_amt) as secured_sale',
                'sum(margin_year_amt) as secured_margin',
                'sum(sfdc_sale_year_amt) as not_secured_sale',
                'sum(sfdc_margin_year_amt) as not_secured_margin',
                'sum(sale_year_amt)+sum(sfdc_sale_year_amt) as forecast_sale',
                'sum(margin_year_amt)+sum(sfdc_margin_year_amt) as forecast_margin'];
            const pl_where_conditions = { ...date_condition };
            const pl_groupBy_cols = ['year'];

            /**
             * SG&A 조회용 컬럼
             * 연도, 전사집계여부[is_total_cc = true (전사) / is_total_cc != true (사업)], 확보
             * 연 조건
             */
            const sga_col_list = ['year', 'is_total_cc', 'sum(labor_year_amt+iv_year_amt+exp_year_amt) as secured_value'];
            const sga_where_conditions = { ...date_condition };
            const sga_groupBy_cols = ['year', 'is_total_cc'];

            /**
             * +++++ TBD +++++
             * 권한 체크하여 사용자가 조회 가능한 조직인지 판별 후 코드 진행
             */

            /**
             * org_id 파라미터값으로 조직정보 조회
             * 
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'lv3_ccorg_cd', 'org_ccorg_cd','org_tp'])
                .where({'org_id': org_id, 'org_tag': req.data?.tag});

            if (!orgInfo) return '조직 조회 실패';

            // 조직정보 데이터 변수 설정
            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id'
            let lv3_ccorg_cd = orgInfo.lv3_ccorg_cd;
            let org_tp = orgInfo.org_tp;

            // 조회하는 pl view를 조직 정보에 따라 pl_wideview_org_view에서 pl_wideview_account_org_view로 변경
            let pl_view = pl_org_view
            if(!['lv1','lv2'].includes(org_level) && ((org_tp === 'hybrid' && lv3_ccorg_cd === '237100') || org_tp === 'account')){
                pl_view = pl_account_view
            }
            
            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_column = pl_col_list;
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { [org_col_nm]: org_id, and: {...pl_where_conditions} };
            let pl_groupBy = pl_groupBy_cols;

            let sga_column = sga_col_list;
            let sga_where = org_level === 'lv1' ? sga_where_conditions : { [org_col_nm]: org_id, and: {...sga_where_conditions} };
            let sga_groupBy = sga_groupBy_cols;
            
            // DB 쿼리 실행 (병렬)
            const [query, sga_query, sc_pl_query, sc_sga_query, query_target] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(sc_pl_view).columns(sc_pl_list).where(sc_pl_where_conditions).groupBy(...sc_pl_groupBy_cols),
                SELECT.from(sc_view).columns(sc_sga_col_list).where(sc_sga_where_conditions).groupBy(...sc_sga_groupBy_cols),
                get_org_target(req,year,['A01','A02','A03','A04','C01','C02','C08'],'org') // function에 만들어놓은 핸들러를 통해서 원하는 목표값 불러옴 [ex) A01 = '매출']
            ]);
            
            // 입력받은 년도와 전년도 데이터로 분리
            let sga_curr_y_row = sga_query.filter(o => !o.is_total_cc && o.year === year),
                sga_last_y_row = sga_query.filter(o => !o.is_total_cc && o.year === last_year),
                sga_exp_curr_y_row = sga_query.find(o => o.is_total_cc === true && o.year === year),
                sga_exp_last_y_row = sga_query.find(o => o.is_total_cc === true && o.year === last_year),
                pl_curr_y_data = query.find(pl => pl.year === year),
                pl_last_y_data = query.find(pl => pl.year === last_year),
                sc_pl_curr_y_data = sc_pl_query.find(sc => sc.year === year),
                sc_pl_last_y_data = sc_pl_query.find(sc => sc.year === last_year),
                sc_sga_curr_y_data = sc_sga_query.find(sc => sc.year === year),
                sc_sga_last_y_data = sc_sga_query.find(sc => sc.year === last_year),
                curr_target = query_target.find(target => target.org_ccorg_cd === orgInfo.org_ccorg_cd);//입력받은 조직정보에 해당하는 목표값 find
                
            // 전년비에 사용되는 전사 sga, 사업 sga, 매출, 마진 전년도 추정값
            let i_last_sga_forecast = sga_last_y_row.reduce((iSum, oData) => iSum += oData.secured_value, 0),
                i_last_exp_sga_forecast = sga_exp_last_y_row?.secured_value ?? 0,
                i_last_sale_forecast = pl_last_y_data?.forecast_sale ?? 0,
                i_last_margin_forecast = pl_last_y_data?.forecast_margin ?? 0

            // 1,2 레벨일때 자회사 데이터를 추가하기 위하여 매출, 마진, 사업 sga데이터를 선언
            let i_curr_forecast_sale = pl_curr_y_data?.forecast_sale ?? 0,
                i_curr_forecast_margin = pl_curr_y_data?.forecast_margin ?? 0,
                i_curr_secured_sale = pl_curr_y_data?.secured_sale ?? 0,
                i_curr_secured_margin = pl_curr_y_data?.secured_margin ?? 0,
                i_curr_not_secured_sale = pl_curr_y_data?.not_secured_sale ?? 0,
                i_curr_not_secured_margin = pl_curr_y_data?.not_secured_margin ?? 0,
                i_curr_sga = sga_curr_y_row.reduce((iSum, oData) => iSum += oData.secured_value, 0);

            // 1,2레벨일때 자회사 데이터 추가
            if(['lv1','lv2'].includes(org_level)){
                i_curr_forecast_sale += (sc_pl_curr_y_data?.forecast_sale ?? 0)
                i_curr_secured_sale += (sc_pl_curr_y_data?.secured_sale ?? 0)
                i_curr_not_secured_sale += (sc_pl_curr_y_data?.not_secured_sale ?? 0)

                i_curr_forecast_margin += (sc_pl_curr_y_data?.forecast_margin ?? 0)
                i_curr_secured_margin += (sc_pl_curr_y_data?.secured_margin ?? 0)
                i_curr_not_secured_margin += (sc_pl_curr_y_data?.not_secured_margin ?? 0)

                i_last_sale_forecast += (sc_pl_last_y_data?.forecast_sale ?? 0)
                i_last_margin_forecast += (sc_pl_last_y_data?.forecast_margin ?? 0)
                i_last_sga_forecast += (sc_sga_last_y_data?.secured_value ?? 0)

                i_curr_sga += (sc_sga_curr_y_data?.secured_value ?? 0)
            }

            // 매출
            const sale_data =
            {
                "display_order": 1,
                "type": "매출",
                "forecast_value": i_curr_forecast_sale,
                "secured_value": i_curr_secured_sale,
                "not_secured_value": i_curr_not_secured_sale,
                "plan_ratio": (i_curr_forecast_sale) - ((curr_target?.['target_sale'] ?? 0) * 100000000),
                "yoy": (i_curr_forecast_sale) - i_last_sale_forecast
            };

            oResult.push(sale_data);

            // 마진
            const margin_data =
            {
                "display_order": 2,
                "type": "마진",
                "forecast_value": i_curr_forecast_margin,
                "secured_value": i_curr_secured_margin,
                "not_secured_value": i_curr_not_secured_margin,
                "plan_ratio": (i_curr_forecast_margin) - ((curr_target?.['target_margin'] ?? 0) * 100000000),
                "yoy": (i_curr_forecast_margin) - i_last_margin_forecast
            };
            oResult.push(margin_data);

            // 마진율 [마진/매출]
            const margin_rate_data =
            {
                "display_order": 3,
                "type": "마진율",
                "forecast_value": sale_data["forecast_value"] !== 0 ? margin_data["forecast_value"] / sale_data["forecast_value"] : 0,
                "secured_value": sale_data["secured_value"] !== 0 ? margin_data["secured_value"] / sale_data["secured_value"] : 0,
                "not_secured_value": sale_data["not_secured_value"] !== 0 ? margin_data["not_secured_value"] / sale_data["not_secured_value"] : 0,
                "plan_ratio": sale_data["forecast_value"] !== 0 ? ((margin_data["forecast_value"] / sale_data["forecast_value"]) - (curr_target?.['target_margin_rate'] ?? 0) / 100) : 0,
                "yoy": (sale_data["forecast_value"] === 0 ? 0 : (margin_data["forecast_value"]) / sale_data["forecast_value"]) - (i_last_sale_forecast === 0 ? 0 : i_last_margin_forecast / i_last_sale_forecast)
            };
            oResult.push(margin_rate_data);

            // 사업 SG&A
            const sga_data =
            {
                "display_order": 4,
                "type": "사업 SG&A",
                "forecast_value": i_curr_sga,
                "secured_value": i_curr_sga,
                "not_secured_value": 0,
                "plan_ratio": i_curr_sga - ((curr_target?.["target_sga"] ?? 0) * 100000000),
                "yoy": i_curr_sga - i_last_sga_forecast,
            };
            oResult.push(sga_data);

            // 공헌이익 [마진 - 사업SG&A] target_cont_profit
            const contribution_data =
            {
                "display_order": 5,
                "type": "공헌이익",
                "forecast_value": margin_data['forecast_value'] - sga_data['forecast_value'],
                "secured_value": margin_data['secured_value'] - sga_data['secured_value'],
                "not_secured_value": 0,
                "plan_ratio": margin_data['forecast_value'] - sga_data['forecast_value'] - ((curr_target?.["target_cont_profit"] ?? 0) * 100000000),
                "yoy": (margin_data['forecast_value'] - sga_data['forecast_value']) - (i_last_margin_forecast - i_last_sga_forecast)
            };
            oResult.push(contribution_data);

            // 전사 SG&A [공헌이익 - 영업이익]
            const sga_total_data =
            {
                "display_order": 6,
                "type": "전사 SG&A",
                "forecast_value": (sga_exp_curr_y_row?.secured_value ?? 0),
                "secured_value": sga_exp_curr_y_row?.secured_value ?? 0,
                "not_secured_value": 0,
                "plan_ratio": (sga_exp_curr_y_row?.secured_value ?? 0) - ((curr_target?.["target_total_sga"] ?? 0) * 100000000),
                "yoy": (sga_exp_curr_y_row?.secured_value ?? 0) - i_last_exp_sga_forecast
            };
            oResult.push(sga_total_data);

            // 영업이익 [공헌이익 - 전사 SG&A]
            const profit_data =
            {
                "display_order": 7,
                "type": "영업이익",
                "forecast_value": contribution_data['forecast_value'] - sga_total_data['forecast_value'],
                "secured_value": contribution_data['secured_value'] - sga_total_data['secured_value'],
                "not_secured_value": 0,
                "plan_ratio": contribution_data['forecast_value'] - sga_total_data['forecast_value'] - ((curr_target?.["target_sale_profit"] ?? 0) * 100000000),
                "yoy": contribution_data['forecast_value'] - sga_total_data['forecast_value'] - (i_last_margin_forecast - i_last_sga_forecast - i_last_exp_sga_forecast)
            };
            oResult.push(profit_data);

            // 영업이익률 데이터 [영업이익/매출]
            const profit_rate_data =
            {
                "display_order": 8,
                "type": "영업이익률",
                "forecast_value": sale_data['forecast_value'] === 0 ? 0 : profit_data['forecast_value'] / sale_data['forecast_value'],
                "secured_value": sale_data['secured_value'] === 0 ? 0 : profit_data['secured_value'] / sale_data['secured_value'],
                "not_secured_value": 0,
                "yoy": (sale_data['forecast_value'] === 0 ? 0 : ((profit_data['forecast_value'] / sale_data['forecast_value'])) - (i_last_sale_forecast === 0 ? 0 : (i_last_margin_forecast - i_last_sga_forecast - i_last_exp_sga_forecast) / i_last_sale_forecast)),
            };
            // 영업이익 계획비
            let target_profit_rate = (curr_target?.["target_sale"] ?? 0) === 0 ? ((curr_target?.["target_sale_profit"] ?? 0) / curr_target["target_sale"]) : 0;
            profit_rate_data["plan_ratio"] = profit_rate_data["forecast_value"] - target_profit_rate;
            oResult.push(profit_rate_data);

            // 데이터 반환
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};