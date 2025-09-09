const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_ai_forecast_pl', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            // function 호출 리턴 객체
            const aRes = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            /**
             * pl.wideview_view/pl.wideview_account_view [실적]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_org_view = db.entities('pl').wideview_view;
            const pl_account_view = db.entities('pl').wideview_account_view;
            /**
             * pl.wideview_dt_view/pl.wideview_account_dt_view [실적]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const dt_org_view = db.entities('pl').wideview_dt_view;
            const dt_account_view = db.entities('pl').wideview_account_dt_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            /**
             * 자회사 데이터 view
             */
            const sc_pl_view = db.entities('sc').pl_wideview_view

            // function 입력 파라미터
            //const { year, month, org_id, org_tp } = req.data;
            const { year, month = new Date().getMonth() + 1, org_id, org_tp, version_month } = req.data;
            let date_where = { 'year' : year, 'month' : version_month};
            if(month === '12'){
                date_where = {'year' : year, 'month' : { '>=' : version_month}};
            }
            
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','org_name']).where({'org_id': org_id, 'org_tag' : req.data?.tag});

            if (!orgInfo) return '조직 조회 실패';
            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';

            //org_tp 파라미터에따른 조회 view변경
            let pl_view = pl_org_view
            let dt_view = dt_org_view
            if(org_tp === 'account'){
                pl_view = pl_account_view
                dt_view = dt_account_view
            }

            // month파라미터 이후 매출, 마진 계산, 자회사 매출, 마진 계산
            let i_index = Number(month) === 12? 12 : Number(month)+1
            let aForecastSale = [];
            let aForecastMargin = [];
            let a_sc_sale = []
            let a_sc_margin = []
            let a_not_secured_sale = []
            let a_not_secured_margin = []
            for(let i=12; i>=1; i--){
                if(i >= i_index){
                    a_not_secured_sale.push(`sale_m${i}_amt`)
                    a_not_secured_margin.push(`margin_m${i}_amt`)
                    aForecastSale.push(`sale_m${i}_amt`);
                    aForecastMargin.push(`margin_m${i}_amt`);
                }
                a_sc_sale.push(`sale_m${i}_amt`)
                a_sc_margin.push(`margin_m${i}_amt`)
            }
            let s_forecast_sale = Number(month) === 12? 0 : aForecastSale.join(" + ")
            let s_forecast_margin = Number(month) === 12? 0 : aForecastMargin.join(" + ")
            let s_not_sale = Number(month) === 12 ? 0 : `(${a_not_secured_sale.join(' + ')})`
            let s_not_margin = Number(month) === 12 ? 0 : `(${a_not_secured_margin.join(' + ')})`

            /**
             * 자회사 조회 컬럼
             * 미확보 매출/마진, 확보 매출/마진
             * 조회 조건 - 연도, 데이터 타입
             */
            const sc_pl_list = [
                'year',
                `sum(case when src_type = 'D' then ${s_not_sale} else 0 end)/100000000 as not_secured_sale`,
                `sum(case when src_type = 'D' then ${s_not_margin} else 0 end)/100000000 as not_secured_margin`,
                `(ifnull(sum(case when src_type = 'D' then ${s_not_sale} else 0 end),0) + ifnull(sum(case when src_type = 'D' then 0 else (${a_sc_sale.join(' + ')}) end),0))/100000000 as forecast_sale`,
                `(ifnull(sum(case when src_type = 'D' then ${s_not_margin} else 0 end),0) + ifnull(sum(case when src_type = 'D' then 0 else (${a_sc_margin.join(' + ')}) end),0))/100000000 as forecast_margin`,
            ]

            const sc_pl_where_conditions = {'src_type' : {'!=':'WA'}, and:{...date_where}}
            const sc_pl_groupBy_cols = ['year']

            /**
             * pl 조회 컬럼
             * 미확보 매출/마진, 확보 매출/마진
             * 조회 조건 - 연도, 데이터 타입
             */
            let pl_col_list = [
                `(ifnull(sum(case when src_type <> 'D' then sale_year_amt else 0 end),0) + ifnull(sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end),0))/100000000 as sale_year_amt`,
                `ifnull(sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end),0)/100000000 as sfdc_sale_year_amt`,
                `(ifnull(sum(case when src_type <> 'D' then margin_year_amt else 0 end),0) + ifnull(sum(case when src_type = 'D' then ${s_forecast_margin} else 0 end),0))/100000000 as margin_year_amt`,
                `ifnull(sum(case when src_type = 'D' then ${s_forecast_margin} else 0 end),0)/100000000 as sfdc_margin_year_amt`
            ];
            let pl_where_conditions = {year : year, src_type: { '!=':'WA'}, and:{...date_where}}

            /**
             * DT매출 조회 컬럼
             * 미확보 매출/마진, 확보 매출/마진
             * 조회 조건 - 연도, 데이터 타입
             */
            let dt_col_list = [
                `(ifnull(sum(case when src_type <> 'D' then sale_year_amt else 0 end),0) + ifnull(sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end),0))/100000000 as sale_year_amt`,
                `ifnull(sum(case when src_type = 'D' then ${s_forecast_sale} else 0 end),0)/100000000 as sfdc_sale_year_amt`
            ]
            let dt_where_conditions = {year : year, src_type: { '!=':'WA'}, and:{...date_where}}

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            let pl_where = org_level === 'lv1' ? pl_where_conditions : {...pl_where_conditions,[org_col_nm]: org_id}
            let dt_where = org_level === 'lv1' ? dt_where_conditions : {...dt_where_conditions,[org_col_nm]: org_id}
            
            // DB 쿼리 실행 (병렬)
            const [pl_data, dt_data, sc_pl_data]=await Promise.all([
                SELECT.from(pl_view).columns(pl_col_list).where(pl_where),
                SELECT.from(dt_view).columns(dt_col_list).where(dt_where),
                SELECT.from(sc_pl_view).columns(sc_pl_list).where(sc_pl_where_conditions).groupBy(...sc_pl_groupBy_cols)
            ])
            
            // 데이터가 없을 경우 빈배열 return
            if(!pl_data.length && !dt_data.length){
                return []
            }

            // pl 매출, 마진 데이터 (자회사 데이터 추가를 위해서 선언)
            let i_sale_forecast = pl_data[0]?.sale_year_amt ?? 0
            let i_not_secured_sale = pl_data[0]?.sfdc_sale_year_amt ?? 0
            let i_margin_forecast = pl_data[0]?.margin_year_amt ?? 0
            let i_not_secured_margin = pl_data[0]?.sfdc_margin_year_amt ?? 0

            // 퍼센트 포맷 (소수 2자리, 반올림)
            const formatPercent = (n) => Number(((n ?? 0) * 100).toFixed(2)); 
            
            // 1,2레벨일때 자회사 데이터 추가
            if(['lv1_id','lv2_id'].includes(org_col_nm)){
                i_sale_forecast += (sc_pl_data[0]?.forecast_sale ?? 0)
                i_not_secured_sale += (sc_pl_data[0]?.not_secured_sale ?? 0)

                i_margin_forecast += (sc_pl_data[0]?.forecast_margin ?? 0)
                i_not_secured_margin += (sc_pl_data[0]?.not_secured_margin ?? 0)
            }

            let o_sale = {
                type : '매출',
                forecast_value : i_sale_forecast,
                not_secured_value : i_not_secured_sale
            }
            let o_margin = {
                type : '마진',
                forecast_value : i_margin_forecast,
                not_secured_value : i_not_secured_margin
            }
            let o_margin_rate = {
                type : '마진율',
                forecast_value : formatPercent(i_sale_forecast === 0 ? 0 : i_margin_forecast/i_sale_forecast),
                not_secured_value : formatPercent(i_not_secured_sale === 0 ? 0 : i_not_secured_margin/i_not_secured_sale)
            }
            let o_dt_sale = {
                type : 'DT 매출',
                forecast_value : (dt_data[0]?.sale_year_amt ?? 0),
                not_secured_value : dt_data[0]?.sfdc_sale_year_amt ?? 0
            }
            aRes.push(o_sale,o_margin,o_margin_rate,o_dt_sale)

            return aRes;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}