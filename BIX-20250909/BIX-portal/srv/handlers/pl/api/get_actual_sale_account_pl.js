const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');

module.exports = (srv) => {
    srv.on('get_actual_sale_account_pl', async (req) => {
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
             * pl.wideview_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_view;

            //작년 매출값 테이블
            const account_cov_pl_view = db.entities('pl').account_convert_view;

            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            //account 데이터 테이블
            const account_view = db.entities('common').account_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, display_type, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year' : year, 'month' : version_month};
            if(month === '12'){
                date_where = {'year' : year, 'month' : { '>=' : version_month}};
            }

            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_sale_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`sum(sale_m${i}_amt)`);
                }
                a_sale_total_column.push(`sum(sale_m${i}_amt)`);
            };
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const sale_sum_total_col = `case when year='${last_year}' then (` + a_sale_total_column.join(' + ') + ') else 0 end as sale_total_amount_sum';

            // pl 검색 조건
            const pl_col_list = ['year', 'biz_tp_account_cd', s_sale_column];
            const pl_where_conditions = { 'src_type': { 'not in': ['WO', 'D'] }, 'biz_tp_account_cd': { '!=': null, and: { 'biz_tp_account_cd': { '!=': '' } } }, and:{...date_where} };
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];

            // 작년 매출값 검색 조건
            const account_cov_pl_col_list = ['year', 'biz_tp_account_cd', s_sale_column, sale_sum_total_col];
            const account_cov_pl_where_conditions = { 'year': { in: [last_year] }, 'biz_tp_account_cd': { '!=': null, and: { 'biz_tp_account_cd': { '!=': '' } } } };//cov view에는 작년 자료만.
            const account_cov_pl_groupBy_cols = ['year', 'biz_tp_account_cd'];
            
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) {return '조직 조회 실패';}

            //조직 정보
            const org_col_nm = orgInfo.org_level+'_id';

            // pl 검색 조건
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            const pl_groupBy = pl_groupBy_cols;

            //pl_view 선택
            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            };

            // 작년 매출값 검색 조건
            const account_cov_pl_column = account_cov_pl_col_list;
            const account_cov_pl_where = org_col_nm === 'lv1_id' ? account_cov_pl_where_conditions : { ...account_cov_pl_where_conditions, [org_col_nm]: org_id };
            const account_cov_pl_groupBy = account_cov_pl_groupBy_cols;

            // DB 쿼리 실행 (병렬)
            const [target_data, pl_data, account_data, account_cov_pl_data] = await Promise.all([
                get_org_target(req,year, ['A01'],'account'),
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']).where({'tag' : req.data?.tag}).orderBy('sort_order'),
                SELECT.from(account_cov_pl_view).columns(account_cov_pl_column).where(account_cov_pl_where).groupBy(...account_cov_pl_groupBy)
            ]);
            //데이터 없을 경우 빈배열 반환
            const chk_pl = pl_data.find(data=>data.sale_amount_sum);
            if(display_type !== 'chart' && !chk_pl){
                return []
            }

            //금년 매출
            const o_data = {};
            pl_data.forEach(o_pl => {
                const o_find_account = account_data.find(o_account => o_account.biz_tp_account_cd === o_pl.biz_tp_account_cd);
                if (o_find_account) {
                    if (!o_data[`${o_pl.biz_tp_account_cd}`]) {
                        o_data[`${o_pl.biz_tp_account_cd}`] = { account_cd: o_pl.biz_tp_account_cd, account_nm: o_find_account.biz_tp_account_nm, sort_order: o_find_account.sort_order };
                    }
                    if (o_pl.year === year) {
                        o_data[`${o_pl.biz_tp_account_cd}`]['curr_sale'] = o_pl.sale_amount_sum;
                    } 
                }
            })

            //작년 매출
            account_cov_pl_data.forEach(o_pl => {
                const o_find_account = account_data.find(o_account => o_account.biz_tp_account_cd === o_pl.biz_tp_account_cd);
                if (o_find_account) {
                    if (!o_data[`${o_pl.biz_tp_account_cd}`]) {
                        o_data[`${o_pl.biz_tp_account_cd}`] = { account_cd: o_pl.biz_tp_account_cd, account_nm: o_find_account.biz_tp_account_nm, sort_order: o_find_account.sort_order };
                    }
                    if (o_pl.year === last_year) {
                        o_data[`${o_pl.biz_tp_account_cd}`]['last_sale'] = o_pl.sale_amount_sum;
                        o_data[`${o_pl.biz_tp_account_cd}`]['last_sale_total_amount_sum'] = o_pl.sale_total_amount_sum;
                    }
                }
            })
            const a_pl_data = Object.values(o_data);

            //합계 베이스 데이터
            const o_total = {
                sale: { "type": "매출" }
            };

            let i_count = 3;
            account_data.forEach(data =>{
                const o_pl_data = a_pl_data.find(data2 => data2.account_cd === data.biz_tp_account_cd);
                const target_sale = target_data.find(o_target_data => o_target_data.biz_tp_account_cd === data.biz_tp_account_cd)?.target_sale || 0;

                const sale_data =
                {
                    "display_order": ++i_count,
                    "account_cd": data.biz_tp_account_cd,
                    "account_nm": data.biz_tp_account_nm,
                    "type": "매출",
                    "target_curr_y_value": target_sale,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0, 
                    "actual_curr_ym_value_gap": 0,
                    "actual_curr_ym_rate_gap": 0
                };

                if(o_pl_data){
                    sale_data['actual_curr_ym_value'] = o_pl_data?.curr_sale ?? 0;
                    sale_data['actual_last_ym_value'] = o_pl_data?.last_sale ?? 0;
                    sale_data['actual_curr_ym_rate'] = target_sale === 0 ? 0 : (o_pl_data?.curr_sale ?? 0) / (target_sale*100000000);
                    sale_data['actual_last_ym_rate'] = (o_pl_data?.last_sale_total_amount_sum ?? 0) === 0 ? 0 : (o_pl_data?.last_sale ?? 0) / (o_pl_data?.last_sale_total_amount_sum ?? 0);
                    sale_data['actual_curr_ym_value_gap'] = (o_pl_data?.curr_sale ?? 0) - (o_pl_data?.last_sale ?? 0);
                    sale_data['actual_curr_ym_rate_gap'] = (target_sale === 0 ? 0 : (o_pl_data?.curr_sale ?? 0) / (target_sale*100000000)) - ((o_pl_data?.last_sale_total_amount_sum ?? 0) === 0 ? 0 : (o_pl_data?.last_sale ?? 0) / (o_pl_data?.last_sale_total_amount_sum ?? 0));
                
                    o_total['sale']['target_curr_y_value'] = (o_total['sale']['target_curr_y_value'] || 0) + target_sale;
                    o_total['sale']['actual_curr_ym_value'] = (o_total['sale']['actual_curr_ym_value'] || 0) + (o_pl_data?.curr_sale ?? 0);
                    o_total['sale']['actual_last_ym_value'] = (o_total['sale']['actual_last_ym_value'] || 0) + (o_pl_data?.last_sale ?? 0);
                    o_total['sale']['last_total_amount_sum'] = (o_total['sale']['last_total_amount_sum'] || 0) + (o_pl_data?.last_sale_total_amount_sum ?? 0);
                }
                
                oResult.push(sale_data);
            })

            //합계 로직
            const a_total_data = Object.values(o_total);
            a_total_data.forEach((o_total, i) => {
                const o_temp = {
                    "display_order": i + 1,
                    "account_cd": org_id,
                    "account_nm": "합계",
                    "type": o_total.type,
                    "target_curr_y_value": o_total?.target_curr_y_value ?? 0,
                    "actual_curr_ym_value": o_total?.actual_curr_ym_value ?? 0,
                    "actual_last_ym_value": o_total?.actual_last_ym_value ?? 0,
                    "actual_curr_ym_rate": ((o_total?.target_curr_y_value ?? 0) === 0 ? 0 : (o_total?.actual_curr_ym_value ?? 0)/(o_total.target_curr_y_value*100000000)),
                    "actual_last_ym_rate": ((o_total?.last_total_amount_sum ?? 0) === 0 ? 0 : (o_total?.actual_last_ym_value ?? 0)/(o_total.last_total_amount_sum)),
                    "actual_curr_ym_value_gap": (o_total?.actual_curr_ym_value ?? 0) - (o_total?.actual_last_ym_value ?? 0),
                    "actual_curr_ym_rate_gap": ((o_total?.target_curr_y_value ?? 0) === 0 ? 0 : (o_total?.actual_curr_ym_value ?? 0)/(o_total.target_curr_y_value*100000000)) - ((o_total?.actual_curr_ym_value ?? 0) - (o_total?.actual_last_ym_value ?? 0))
                }
                oResult.unshift(o_temp);
            })

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}