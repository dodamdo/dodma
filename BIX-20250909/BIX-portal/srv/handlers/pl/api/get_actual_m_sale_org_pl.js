const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_actual_m_sale_org_pl', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            let oResult = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            
            /**
             * [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_org_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, org_tp, version_month } = req.data;
            let date_where = { 'year' : year, 'month' : version_month};
            if(month === '12'){
                date_where = {'year' : year, 'month' : { '>=' : version_month}};
            }
            
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo){return '조직 조회 실패';}

            //조직 정보
            const org_col_nm = orgInfo.org_level+'_id';
            
            //검색에 사용할 column 구성
            const a_sale_column = [];
            const a_margin_column = [];
            for (let i = 1; i <= Number(month); i++) {
                a_sale_column.push(`ifnull(sum(sale_m${i}_amt), 0)`);
                a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`);
            };
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';

            let search_org, search_org_name, search_org_ccorg;
            if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id' || org_col_nm === 'lv3_id'){
                search_org = 'div_id';
                search_org_name = 'div_name';
                search_org_ccorg = 'div_ccorg_cd';
            }else if(org_col_nm === 'div_id'){
                search_org = 'hdqt_id';
                search_org_name = 'hdqt_name';
                search_org_ccorg = 'hdqt_ccorg_cd';
            }else if(org_col_nm === 'hdqt_id' || org_col_nm === 'team_id'){
                search_org = 'team_id';
                search_org_name = 'team_name';
                search_org_ccorg = 'team_ccorg_cd';
            }else{return;}

            //전체 조직 데이터
            const org_query = await SELECT.from(org_full_level).where({ 'org_tag' : req.data?.tag });

            //ackerton 로직
            const ackerton_list = [];
            if((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp !== 'account'){
                org_query.forEach(data=>{
                    if (!ackerton_list.find(data2 => data2 === data[search_org]) && data[search_org] && data['lv3_ccorg_cd'] === '610000') {
                        ackerton_list.push(data.org_id);
                    }
                });
            }

            //조직 리스트
            let org_list = [];
            let account_list=[];
            if(org_col_nm === 'lv1_id'){
                org_query.forEach(data=>{
                    if(data.org_tp === 'account'){
                        account_list.push(data.org_id);
                    }
                });
            }
            
            org_query.forEach(data=>{
                if(!org_list.find(data2=>data2.id === data[search_org]) && data[search_org] && data[org_col_nm] === org_id){
                    let oTemp = {
                        id : data[search_org],
                        name : data[search_org_name],
                        ccorg : data[search_org_ccorg],
                        org_order : data['org_order'],
                        org_tp : data['org_tp']
                    };

                    if(org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id'){
                        if(!account_list.includes(oTemp.id) && !ackerton_list.includes(oTemp.id) && oTemp.org_tp === 'delivery'){
                            org_list.push(oTemp);
                        }
                    }else{
                        org_list.push(oTemp);
                    };
                };
            });
            
            //pl 검색 조건
            const pl_col_list = ['year', s_sale_column, s_margin_column, search_org, search_org_name];
            const pl_col = org_col_nm === 'lv1_id' ? [...pl_col_list, 'org_tp'] : pl_col_list;
            const pl_where_conditions = { 'org_tp': {'!=' : 'account'}, and:{...date_where} };   // Biz 조직 제거
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            const pl_groupBy_cols = ['year', search_org, search_org_name];
            const pl_groupBy = org_col_nm === 'lv1_id' ? [...pl_groupBy_cols, 'org_tp'] : pl_groupBy_cols;

            // pl_view 선택
            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            }
            // DB 쿼리 실행 (병렬)
            const [pl_data, target_data] = await Promise.all([
                SELECT.from(pl_view_select).columns(pl_col).where(pl_where).groupBy(...pl_groupBy),
                get_org_target(req,year, ['A01', 'A03', 'A02'],'org')
            ]);
            
            let pl_sedata;
            let o_data={};
            if(org_col_nm === 'lv1_id'){
                pl_data.forEach(data=>{
                    if(data.org_tp !== "account"){
                        if(!o_data[data[search_org]]){
                            o_data[data[search_org]] = {div_id:data.div_id, div_name:data.div_name, year:year, sale_amount_sum:0, margin_amount_sum:0};
                        }
                        o_data[data[search_org]]["sale_amount_sum"] += (data?.["sale_amount_sum"] ?? 0);
                        o_data[data[search_org]]["margin_amount_sum"] += (data?.["margin_amount_sum"] ?? 0);
                    }
                });
                pl_sedata = Object.values(o_data);
            }else{
                pl_sedata = pl_data;
            };

            // pl_data 결과 값 flat 하게 데이터 구성
            const flat_pl = pl_sedata.reduce((acc, item) =>{
                const main = item[search_org];
                const sub = item['year'];
                const rest = {...item};
                delete rest[search_org];
                delete rest['year'];
                Object.entries(rest).forEach(([key, value])=>{
                    acc[`_${main}_${sub}_${key}`] = value;
                });
                return acc;
            }, {});

            // target 결과 값 flat 하게 데이터 구성
            const flat_target = target_data.reduce((acc, item) =>{
                const main = item['org_id'];
                const rest = {...item};
                delete rest['org_id'];
                Object.entries(rest).forEach(([key, value])=>{
                    acc[`_${main}_${key}`] = value;
                });
                return acc;
            }, {});

            //데이터 구성
            const org_data = [];
            org_list.forEach(data=>{
                const temp_data = {
                    "display_order": data.org_order,
                    "org_id": data.id,
                    "org_name": data.name,
                    "sale" : flat_pl?.[`_${data.id}_${year}_sale_amount_sum`] ?? 0,
                    "sale_target" : (flat_target?.[`_${data.id}_target_sale`] ?? 0)*100000000,
                    "margin" : flat_pl?.[`_${data.id}_${year}_margin_amount_sum`] ?? 0,
                    "margin_target" : (flat_target?.[`_${data.id}_target_margin`] ?? 0)*100000000,
                    "margin_rate" : (flat_pl?.[`_${data.id}_${year}_sale_amount_sum`] ?? 0) === 0 ? 0 : ((flat_pl?.[`_${data.id}_${year}_margin_amount_sum`] ?? 0) / (flat_pl?.[`_${data.id}_${year}_sale_amount_sum`] ?? 0))*100,
                    "margin_rate_target" : (flat_target?.[`_${data.id}_target_margin_rate`] ?? 0)
                }

                org_data.push(temp_data);
            });
            oResult.push(...org_data);
            
            //합계 데이터 구성
            if(org_col_nm === 'div_id'){
                const total = {
                    "display_order": 0,
                    "org_id": org_id,
                    "org_name": orgInfo.org_name,
                    "sale" : 0,
                    "sale_target" : (flat_target?.[`_${org_id}_target_sale`] ?? 0)*100000000,
                    "margin" : 0,
                    "margin_target" : (flat_target?.[`_${org_id}_target_margin`] ?? 0)*100000000,
                    "margin_rate" : 0,
                    "margin_rate_target" : (flat_target?.[`_${org_id}_target_margin_rate`] ?? 0)
                };
                pl_sedata.forEach(data=>{
                    total.sale += data.sale_amount_sum;
                    total.margin += data.margin_amount_sum;
                })
                total.margin_rate = total.sale === 0 ? 0 : (total.margin / total.sale) *100;
                oResult.unshift(total);
            };

            // display_order 순으로 최종 정렬
            const aSortFields = [
                { field: "display_order", order: "asc" },
            ];
            oResult = sort_array(oResult, aSortFields);

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}