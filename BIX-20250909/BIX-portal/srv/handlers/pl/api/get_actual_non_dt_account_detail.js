const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_actual_non_dt_account_detail', async (req) => {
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
            const pl_view = db.entities('pl').wideview_non_dt_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_non_dt_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            
            //account 구조 테이블
            const account_view = db.entities('common').account_view
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month }} };
            }

            // 조회용 컬럼 구성
            const a_sale_column = [];
            const a_sale_total_column = [];
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`sum(sale_m${i}_amt)`);
                }
                a_sale_total_column.push(`sum(sale_m${i}_amt)`);
            };

            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const s_sale_total_column = `case when year='${last_year}' then (` + a_sale_total_column.join(' + ') + ') else 0 end as sale_total_amount_sum';
           
            const pl_col_list = ['year', 'biz_tp_account_cd', s_sale_column, s_sale_total_column];
            const pl_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const pl_groupBy_cols = ['year', 'biz_tp_account_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) return '조직 조회 실패'; // 화면 조회 시 유효하지 않은 조직코드 입력시 예외처리 추가 필요 throw error

            //조직 정보
            let org_col_nm = orgInfo.org_level + '_id';

            //pl 검색 조건
            let pl_column = pl_col_list;
            let pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id};
            let pl_groupBy = pl_groupBy_cols;

            //pl view 선택
            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            }

            // DB 쿼리 실행 (병렬)
            const [pl_data,account_data] = await Promise.all([
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_view).columns(['biz_tp_account_cd','biz_tp_account_nm','sort_order']).where({'tag' : req.data?.tag}).orderBy('sort_order')
            ]);

            // 빈 데이터 일 경우 빈 배열 반환
            let chk_pl = pl_data.find(data=>data.sale_amount_sum);
            if(!chk_pl){ return []; }
           
            //pl_data 1차 가공
            let o_data = {}
            pl_data.forEach(o_pl=>{
                let o_find_account = account_data.find(o_account => o_account.biz_tp_account_cd === o_pl.biz_tp_account_cd);
                if(o_find_account){
                    if(!o_data[`${o_pl.biz_tp_account_cd}`]){
                        o_data[`${o_pl.biz_tp_account_cd}`]={account_cd: o_pl.biz_tp_account_cd,account_nm: o_find_account.biz_tp_account_nm, sort_order:o_find_account.sort_order};
                    }
                    if(o_pl.year === year){
                        o_data[`${o_pl.biz_tp_account_cd}`]['curr_sale'] = o_pl.sale_amount_sum;
                    }else if(o_pl.year === last_year){
                        o_data[`${o_pl.biz_tp_account_cd}`]['last_sale'] = o_pl.sale_amount_sum;
                        o_data[`${o_pl.biz_tp_account_cd}`]['last_sum_sale'] = o_pl.sale_total_amount_sum;
                    }
                }
            })
            let a_pl_data = Object.values(o_data);

            //합계 데이터에 사용될 베이스 구성
            let o_total = { "display_order": 0, "account_cd": 'total', "account_nm": '합계', "actual_curr_ym_value":0, "actual_last_ym_value":0, "actual_last_y_sum_value":0, "actual_curr_ym_rate":0, "actual_last_ym_rate":0};

            //데이터 구성
            account_data.forEach((data,i)=>{
                let o_temp = {
                    "display_order": data.sort_order,
                    "account_cd": data.biz_tp_account_cd,
                    "account_nm": data.biz_tp_account_nm,
                    "target_curr_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0,
                    "actual_curr_ym_value_gap": 0,
                };
                a_pl_data.forEach((o_pl_data)=>{
                    if(o_pl_data.account_cd === data.biz_tp_account_cd){
                        o_temp["target_curr_y_value"] = 0;
                        o_temp["actual_curr_ym_value"] = o_pl_data?.['curr_sale'] ?? 0;
                        o_temp["actual_last_ym_value"] = o_pl_data?.['last_sale'] ?? 0;
                        o_temp["actual_curr_ym_rate"] = 0;
                        o_temp["actual_last_ym_rate"] = 0;
                        o_temp["actual_curr_ym_value_gap"] = (o_pl_data?.['curr_sale'] ?? 0) - (o_pl_data?.['last_sale'] ?? 0);
                    };
                    
                    if(i===0){
                        o_total['actual_curr_ym_value'] = (o_total['actual_curr_ym_value'] || 0) + (o_pl_data?.['curr_sale']??0);
                        o_total['actual_last_ym_value'] = (o_total['actual_last_ym_value'] || 0) + (o_pl_data?.['last_sale']??0);
                        o_total['actual_last_y_sum_value'] = (o_total['actual_last_y_sum_value'] || 0) + (o_pl_data?.['last_sum_sale']??0);
                    };
                });
                oResult.push(o_temp);
            });

            //정렬
            oResult.sort((a,b)=>a.display_order - b.display_order);

            //합계 gap 값 계산 및 최종 배열의 가장 앞에 데이터 넣기
            o_total['actual_curr_ym_value_gap'] = o_total['actual_curr_ym_value'] - o_total['actual_last_ym_value'];
            oResult.unshift(o_total);

            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}