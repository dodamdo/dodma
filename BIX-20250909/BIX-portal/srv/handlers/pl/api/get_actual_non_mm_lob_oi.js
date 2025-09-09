const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_actual_non_mm_lob_oi', async (req) => {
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
             * pl.wideview_non_mm_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_non_mm_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_non_mm_view;
            /**
             * common.org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;
            
            //lob 코드 얻기 위한 header id
            const code_header = db.entities('common').code_header;
            const code_item = db.entities('common').code_item;
            const a_codeHeader = await SELECT.one.from(code_header).columns(['ID']).where({'category':'BD2'});
            const s_header_id = a_codeHeader['ID'];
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
            const a_margin_column = [];
            for(let i=1;i<=Number(month); i++){
                a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`)
                a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
            }
            const s_sale_column = "("+a_sale_column.join(' + ')+') as sale_amount_sum';
            const s_margin_column = "("+a_margin_column.join(' + ')+') as margin_amount_sum';

            //nonmm 검색 조건
            const pl_col_list = ['year', 'bd_n2_cd', s_sale_column, s_margin_column];
            const pl_where_conditions = { 'is_delivery': true, 'src_type': { 'not in':['WA','D']}, and:{...date_where}};
            const pl_groupBy_cols = ['year', 'bd_n2_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo){return '조직 조회 실패';}

            //조직 정보
            const org_col_nm = orgInfo.org_level+'_id';

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            const pl_groupBy = pl_groupBy_cols;

            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            }

            // DB 쿼리 실행 (병렬)
            const [pl_data, code_item_data] = await Promise.all([
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(code_item).columns(['name','value','sort_order']).where({'delete_yn':false,'use_yn':true,'header_ID':s_header_id})
            ]);

            //데이터 없을 시 빈배열 반환
            if(!pl_data.length){
                return [];
            }
            
            // 데이터 가공
            const o_data = {};
            pl_data.forEach(o_pl=>{
                const o_find_account = code_item_data.find(data => data.name === o_pl.bd_n2_cd);
                if(o_find_account){
                    if(!o_data[`${o_pl.bd_n2_cd}`]){
                        o_data[`${o_pl.bd_n2_cd}`]={lob_name: o_find_account.name, display_order:o_find_account.value};
                    }
                    if(o_pl.year === year){
                        o_data[`${o_pl.bd_n2_cd}`]['curr_sale'] = o_pl?.sale_amount_sum ?? 0;
                        o_data[`${o_pl.bd_n2_cd}`]['curr_margin'] = o_pl?.margin_amount_sum ?? 0;
                        o_data[`${o_pl.bd_n2_cd}`]['curr_margin_rate'] = (o_pl?.sale_amount_sum ?? 0) === 0 ? 0 : (o_pl?.margin_amount_sum ?? 0)/o_pl.sale_amount_sum;
                    }else{
                        o_data[`${o_pl.bd_n2_cd}`]['last_sale'] = o_pl?.sale_amount_sum ?? 0;
                        o_data[`${o_pl.bd_n2_cd}`]['last_margin'] = o_pl?.margin_amount_sum ?? 0;
                        o_data[`${o_pl.bd_n2_cd}`]['last_margin_rate'] = (o_pl?.sale_amount_sum ?? 0) === 0 ? 0 : (o_pl?.margin_amount_sum ?? 0)/o_pl.sale_amount_sum;
                    }
                }
            })
            const a_data = Object.values(o_data);

            //합계값 베이스
            const o_total = {
                sale: {"type": "매출"},
                margin: {"type": "마진"},
                margin_rate: {"type": "마진율"}
            }; 

            //최종 데이터 구성
            let i_count = 2;
            code_item_data.forEach((data,i)=>{
                const o_sale_temp = {
                    "display_order": ++i_count,
                    "lob_name": data.name,
                    "type":'매출',
                    "target_curr_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0
                }
                const o_margin_temp = {
                    "display_order": ++i_count,
                    "lob_name": data.name,
                    "type":'마진',
                    "target_curr_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0
                }
                const o_margin_rate_temp = {
                    "display_order": ++i_count,
                    "lob_name": data.name,
                    "type":'마진율',
                    "target_curr_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0
                }

                a_data.forEach(a_data=>{
                    if(a_data.lob_name === data.name){
                        o_sale_temp["target_curr_y_value"] = 0;
                        o_sale_temp["actual_curr_ym_value"] = a_data?.curr_sale ?? 0;
                        o_sale_temp["actual_last_ym_value"] = a_data?.last_sale ?? 0;
                        o_sale_temp["actual_curr_ym_rate"] = 0;
                        o_sale_temp["actual_last_ym_rate"] = 0;
                            
                        o_margin_temp["target_curr_y_value"] = 0;
                        o_margin_temp["actual_curr_ym_value"] = a_data?.curr_margin ?? 0;
                        o_margin_temp["actual_last_ym_value"] = a_data?.last_margin ?? 0;
                        o_margin_temp["actual_curr_ym_rate"] = 0;
                        o_margin_temp["actual_last_ym_rate"] = 0;

                        o_margin_rate_temp["target_curr_y_value"] = 0;
                        o_margin_rate_temp["actual_curr_ym_value"] = a_data?.curr_margin_rate ?? 0;
                        o_margin_rate_temp["actual_last_ym_value"] = a_data?.last_margin_rate ?? 0;
                        o_margin_rate_temp["actual_curr_ym_rate"] = 0;
                        o_margin_rate_temp["actual_last_ym_rate"] = 0;

                        o_total['sale']['target_curr_y_value'] = 0;
                        o_total['sale']['actual_curr_ym_value'] = (o_total['sale']['actual_curr_ym_value'] || 0) + o_sale_temp?.actual_curr_ym_value ?? 0;
                        o_total['sale']['actual_last_ym_value'] = (o_total['sale']['actual_last_ym_value'] || 0) + o_sale_temp?.actual_last_ym_value ?? 0;
                        o_total['margin']['target_curr_y_value'] = 0;
                        o_total['margin']['actual_curr_ym_value'] = (o_total['margin']['actual_curr_ym_value'] || 0) + o_margin_temp?.actual_curr_ym_value ?? 0;
                        o_total['margin']['actual_last_ym_value'] = (o_total['margin']['actual_last_ym_value'] || 0) + o_margin_temp?.actual_last_ym_value ?? 0;
                    };
                })
                oResult.push(o_sale_temp,o_margin_temp,o_margin_rate_temp);
            });

            //정렬
            oResult.sort((a,b)=>a.display_order - b.display_order);

            //합계
            o_total['margin_rate']['actual_curr_ym_value'] = (o_total['sale']['actual_curr_ym_value'] ?? 0) === 0 ? 0 : (o_total['margin']['actual_curr_ym_value'] ?? 0) / (o_total['sale']['actual_curr_ym_value']);
            const a_total_data = Object.values(o_total);
            const a_total=[];
            a_total_data.forEach((o_total, i)=>{
                const o_temp = {
                    "display_order": i,
                    "lob_name": "합계",
                    "type": o_total.type,
                    "target_curr_y_value": o_total?.target_curr_y_value ?? 0,
                    "actual_curr_ym_value": o_total?.actual_curr_ym_value ?? 0,
                    "actual_last_ym_value": o_total?.actual_last_ym_value ?? 0,
                    "actual_curr_ym_rate": (o_total?.target_curr_y_value ?? 0) === 0 ? 0 : (o_total?.actual_curr_ym_value ?? 0)/(o_total.target_curr_y_value*100000000),
                    "actual_last_ym_rate": (o_total?.target_last_y_value ?? 0) === 0 ? 0 : (o_total?.actual_last_ym_value ?? 0)/(o_total.target_last_y_value*100000000)
                };
                a_total.push(o_temp);
            })
            oResult.unshift(...a_total);

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}