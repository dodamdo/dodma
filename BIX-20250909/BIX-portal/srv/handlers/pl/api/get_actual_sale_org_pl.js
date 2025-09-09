const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_actual_sale_org_pl', async (req) => {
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
            const pl_wide_view = db.entities('pl').wideview_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;

            //common_org_type 1,2레벨 기타 로직을 위해 호출
            const common_org_type = db.entities('common').org_type;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, org_tp, display_type, version_month } = req.data;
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
            for (let i = 1; i <= 12; i++) {
                if (i <= Number(month)) {
                    a_sale_column.push(`sum(sale_m${i}_amt)`)
                    a_margin_column.push(`sum(margin_m${i}_amt)`)
                };
                a_sale_total_column.push(`sum(sale_m${i}_amt)`)
                a_margin_total_column.push(`sum(margin_m${i}_amt)`)
            };
            const sale_sum_col = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';
            const sale_sum_total_col = "(" + a_sale_total_column.join(' + ') + ') as sale_total_amount_sum';
            const margin_sum_col = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const margin_sum_total_col = "(" + a_margin_total_column.join(' + ') + ') as margin_total_amount_sum';

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) {return '조직 조회 실패';}

            //조직 정보
            const org_col_nm = orgInfo.org_level + '_ccorg_cd';
            
            let search_org, search_org_name, search_org_ccorg, child_level;
            if (orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2' || orgInfo.org_level === 'lv3') {
                search_org = 'div_id';
                search_org_name = 'div_name';
                search_org_ccorg = 'div_ccorg_cd';
                child_level = 'div';
            } else if (orgInfo.org_level === 'div') {
                search_org = 'hdqt_id';
                search_org_name = 'hdqt_name';
                search_org_ccorg = 'hdqt_ccorg_cd';
                child_level = 'hdqt';
            } else if (orgInfo.org_level === 'hdqt') {
                search_org = 'team_id';
                search_org_name = 'team_name';
                search_org_ccorg = 'team_ccorg_cd';
                child_level = 'team';
            } else { return; }

            /**
             * 매출 조회용 SELECT 컬럼 - 전사, 부문, 본부 공통으로 사용되는 컬럼 조건 (+ 연, 월, 부문, 본부 조건별 추가)
             */
            const pl_col_list = ['year', 'lv1_ccorg_cd', 'lv3_ccorg_cd', 'org_tp', sale_sum_col, sale_sum_total_col, margin_sum_col, margin_sum_total_col, search_org, search_org_name, search_org_ccorg];
            const pl_where_conditions = date_where;
            const account_pl_where = (orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') ? pl_where_conditions : { [org_col_nm]: orgInfo.org_ccorg_cd, and:{...pl_where_conditions} };
            const pl_where = (orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') ? pl_where_conditions : { [org_col_nm]: orgInfo.org_ccorg_cd, and:{...pl_where_conditions} };
            const pl_groupBy_cols = ['year', 'lv1_ccorg_cd', 'lv3_ccorg_cd', 'org_tp', search_org, search_org_name, search_org_ccorg];

            // DB 쿼리 실행 (병렬)
            const [pl_data, account_pl_data, target_data, org_query] = await Promise.all([
                SELECT.from(pl_view).columns(pl_col_list).where(pl_where).groupBy(...pl_groupBy_cols),
                SELECT.from(account_pl_view).columns(pl_col_list).where(account_pl_where).groupBy(...pl_groupBy_cols),
                get_org_target(req,year, ['A01', 'A03', 'A02'],'org'),
                SELECT.from(org_full_level).where({ 'org_tag' : req.data?.tag })
            ]);

            //데이터 없을 경우 빈배열 리턴
            if(display_type !== 'chart' && !pl_data.length && !account_pl_data.length){
                return [];
            }

            //org 정리 및 ackerton 리스트 작성
            const org_query_data = [];
            const ackerton_list = [];
            org_query.forEach(data=>{
                if(data[org_col_nm] === orgInfo.org_ccorg_cd && data['org_level'] !== 'team' && data['org_level'] === child_level){
                    org_query_data.push(data);
                }
                if(orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2'){
                    if (!ackerton_list.find(data2 => data2 === data[search_org_ccorg]) && data[search_org_ccorg] && data['lv3_ccorg_cd'] === '610000') {
                        ackerton_list.push(data[search_org_ccorg]);
                    }
                }
            });

            const org_list = [];
            org_query_data.forEach(data => {
                if (!org_list.find(data2 => data2.id === data[search_org]) && data[search_org] && data.org_level !== 'team') {
                    const oTemp = {
                        id: data[search_org],
                        name: data[search_org_name],
                        ccorg: data[search_org_ccorg],
                        org_order: data['org_order'],
                        org_tp: data['org_tp']
                    };
                    
                    if(orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2'){
                        if(!ackerton_list.find(data3 => data3 === oTemp.ccorg) && data.org_tp === org_tp){
                            org_list.push(oTemp);
                        }
                    }else{
                        org_list.push(oTemp);
                    }
                };
            });

            //1, 2레벨 검색시 ackerton 데이터 수집
            let ackerton_org, ackerton_data;
            if((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp !== 'account'){
                ackerton_org = org_query.find(data=>data.org_ccorg_cd === '610000');
                org_list.push({
                    id: ackerton_org['org_id'],
                    name: ackerton_org['org_name'],
                    ccorg: ackerton_org['org_ccorg_cd'],
                    org_order: ackerton_org['org_order'],
                    org_tp: ackerton_org['org_tp']
                });

                ackerton_data = {
                    id:ackerton_org['org_id'], ccorg: ackerton_org['org_ccorg_cd'], name:ackerton_org['org_name'], 
                    curr_sale_ym_value : 0, last_sale_ym_value:0, curr_sale_y_total_value : 0, last_sale_y_total_value:0, 
                    curr_margin_ym_value : 0, last_margin_ym_value:0, curr_margin_y_total_value : 0, last_margin_y_total_value:0
                };
            };

            //합계용 데이터 베이스 준비
            let s_total = orgInfo.org_name;
            if(orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2'){
                if(org_tp === 'account'){
                    s_total = 'Biz 합계';
                }else{
                    s_total = 'Service 합계';
                }
            }else if(orgInfo.org_level === 'lv3' || orgInfo.org_level === 'div'){
                s_total = '합계';
            }
            const total_target = target_data.find(data2=>data2.org_ccorg_cd === orgInfo.org_ccorg_cd);
            const total_data = [
                {
                    "display_order": 0,
                    "org_order": "001",
                    "org_id": org_id,
                    "org_name": s_total,
                    "type": '매출',
                    "target_curr_y_value": total_target?.target_sale ?? 0,
                    "target_last_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0,
                    "actual_curr_ym_value_gap": 0,
                    "actual_curr_ym_rate_gap": 0
                },
                {
                    "display_order": 1,
                    "org_order": "001",
                    "org_id": org_id,
                    "org_name": s_total,
                    "type": '마진',
                    "target_curr_y_value": total_target?.target_margin ?? 0,
                    "target_last_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0,
                    "actual_curr_ym_value_gap": 0,
                    "actual_curr_ym_rate_gap": 0
                },
                {
                    "display_order": 2,
                    "org_order": "001",
                    "org_id": org_id,
                    "org_name": s_total,
                    "type": '마진율',
                    "target_curr_y_value": (total_target?.target_margin_rate ?? 0) / 100,
                    "target_last_y_value": 0,
                    "actual_curr_ym_value": 0,
                    "actual_last_ym_value": 0,
                    "actual_curr_ym_rate": 0,
                    "actual_last_ym_rate": 0,
                    "actual_curr_ym_value_gap": 0,
                    "actual_curr_ym_rate_gap": 0
                }
            ];

            //service용 데이터 취합 function
            function create_delivery_data(data, type){
                if(type === 'delivery'){
                    data[search_org_ccorg] = null;
                }

                if(!o_pl_data[data[search_org_ccorg]]){
                    o_pl_data[data[search_org_ccorg]] = {id:data[search_org], ccorg: data[search_org_ccorg], name:data[search_org_name], 
                        curr_sale_ym_value : 0, last_sale_ym_value:0, curr_sale_y_total_value : 0, last_sale_y_total_value:0, 
                        curr_margin_ym_value : 0, last_margin_ym_value:0, curr_margin_y_total_value : 0, last_margin_y_total_value:0};
                }
                if(data.year === year){
                    o_pl_data[data[search_org_ccorg]].curr_sale_ym_value += data?.sale_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].curr_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].curr_margin_ym_value += data?.margin_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].curr_margin_y_total_value += data?.margin_total_amount_sum ?? 0;

                    total_data[0].actual_curr_ym_value += data?.sale_amount_sum ?? 0;
                    total_data[1].actual_curr_ym_value += data?.margin_amount_sum ?? 0;
                }else if(data.year === last_year){
                    o_pl_data[data[search_org_ccorg]].last_sale_ym_value += data?.sale_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].last_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].last_margin_ym_value += data?.margin_amount_sum ?? 0;
                    o_pl_data[data[search_org_ccorg]].last_margin_y_total_value += data?.margin_total_amount_sum ?? 0;

                    total_data[0].actual_last_ym_value += data?.sale_amount_sum ?? 0;
                    total_data[1].actual_last_ym_value += data?.margin_amount_sum ?? 0;
                    total_data[0].target_last_y_value += data?.sale_total_amount_sum ?? 0;
                    total_data[1].target_last_y_value += data?.margin_total_amount_sum ?? 0;
                }
            }

            //delivery용 데이터
            const o_pl_data = {};
            if(pl_data?.length && ((orgInfo.org_level !== 'lv1' && orgInfo.org_level !== 'lv2' && orgInfo.lv3_ccorg_cd!=='237100') || ((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'delivery'))){
                pl_data.forEach(data=>{
                    if((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'delivery'){
                        if(data.org_tp === 'delivery'){
                            create_delivery_data(data);
                        }else{
                            create_delivery_data(data, 'delivery');
                        }
                    }else if(orgInfo.org_level != 'lv1' && orgInfo.org_level != 'lv2'){
                        create_delivery_data(data);
                    }

                    if(data.lv3_ccorg_cd === '610000' && (orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'delivery'){
                        if(data.year === year){
                            ackerton_data.curr_sale_ym_value += data?.sale_amount_sum ?? 0;
                            ackerton_data.curr_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                            ackerton_data.curr_margin_ym_value += data?.margin_amount_sum ?? 0;
                            ackerton_data.curr_margin_y_total_value += data?.margin_total_amount_sum ?? 0;
                        }else if(data.year === last_year){
                            ackerton_data.last_sale_ym_value += data?.sale_amount_sum ?? 0;
                            ackerton_data.last_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                            ackerton_data.last_margin_ym_value += data?.margin_amount_sum ?? 0;
                            ackerton_data.last_margin_y_total_value += data?.margin_total_amount_sum ?? 0;
                        }
                    }
                })
            }

            const a_pl_data = Object.values(o_pl_data);
            if((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp !== 'account'){
                a_pl_data.push(ackerton_data);
            }

            //account 데이터 취합 function
            function create_account_data(data, type){
                if(type === 'delivery'){
                    data[search_org_ccorg] = null;
                }

                if(!o_account_pl_data[data[search_org_ccorg]]){
                    o_account_pl_data[data[search_org_ccorg]] = {id:data[search_org], ccorg: data[search_org_ccorg], name:data[search_org_name], 
                        curr_sale_ym_value : 0, last_sale_ym_value:0, curr_sale_y_total_value : 0, last_sale_y_total_value:0, 
                        curr_margin_ym_value : 0, last_margin_ym_value:0, curr_margin_y_total_value : 0, last_margin_y_total_value:0};
                }

                if(data.year === year){
                    o_account_pl_data[data[search_org_ccorg]].curr_sale_ym_value += data?.sale_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].curr_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].curr_margin_ym_value += data?.margin_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].curr_margin_y_total_value += data?.margin_total_amount_sum ?? 0;

                    total_data[0].actual_curr_ym_value += data?.sale_amount_sum ?? 0;
                    total_data[1].actual_curr_ym_value += data?.margin_amount_sum ?? 0;
                }else if(data.year === last_year){
                    o_account_pl_data[data[search_org_ccorg]].last_sale_ym_value += data?.sale_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].last_sale_y_total_value += data?.sale_total_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].last_margin_ym_value += data?.margin_amount_sum ?? 0;
                    o_account_pl_data[data[search_org_ccorg]].last_margin_y_total_value += data?.margin_total_amount_sum ?? 0;

                    total_data[0].actual_last_ym_value += data?.sale_amount_sum ?? 0;
                    total_data[1].actual_last_ym_value += data?.margin_amount_sum ?? 0;
                    total_data[0].target_last_y_value += data?.sale_total_amount_sum ?? 0;
                    total_data[1].target_last_y_value += data?.margin_total_amount_sum ?? 0;
                }
            }

            //account용 데이터
            const o_account_pl_data = {};
            if(account_pl_data?.length && (((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'account') || orgInfo.lv3_ccorg_cd ==='237100')){
                account_pl_data.forEach(data=>{
                    create_account_data(data);
                })
            }

            //1,2레벨 검색시 account 데이터 추가용 로직
            if((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'account'){
                const delivery_org = await SELECT.from(common_org_type).columns(['ccorg_cd','org_tp']).where({ 'org_tp' : {'!=':'account'} });

                const a_delivery_org_data = [];
                if(delivery_org?.length > 0){
                    delivery_org.forEach(data=>{
                        a_delivery_org_data.push(data.ccorg_cd);
                    })
                }

                const account_pl_delivery_data  = await SELECT.from(pl_wide_view).columns(pl_col_list).where({ 'src_type': { 'not in': ['WA', 'D'] }, 'rodr_div_ccorg_cd': {'in' : a_delivery_org_data}, and:{...date_where} }).groupBy(...pl_groupBy_cols);

                if(account_pl_delivery_data?.length > 0){
                    account_pl_delivery_data.forEach(data=>{
                        create_account_data(data, 'delivery');
                    })
                }
            }
            const a_account_pl_data = Object.values(o_account_pl_data);

            // 합계 데이터 구성
            total_data[0].actual_curr_ym_rate = (total_data[0]?.target_curr_y_value ?? 0) === 0 ? 0 : (total_data[0]?.actual_curr_ym_value ?? 0) / (total_data[0]?.target_curr_y_value*100000000);
            total_data[0].actual_last_ym_rate = (total_data[0]?.target_last_y_value ?? 0) === 0 ? 0 : (total_data[0]?.actual_last_ym_value ?? 0) / (total_data[0]?.target_last_y_value);
            total_data[0].actual_curr_ym_value_gap = (total_data[0]?.actual_curr_ym_value ?? 0)- (total_data[0]?.actual_last_ym_value ?? 0);
            total_data[0].actual_curr_ym_rate_gap = (total_data[0]?.actual_curr_ym_rate ?? 0) - (total_data[0]?.actual_last_ym_rate ?? 0);

            total_data[1].actual_curr_ym_rate = (total_data[1]?.target_curr_y_value ?? 0) === 0 ? 0 : (total_data[1]?.actual_curr_ym_value ?? 0) / (total_data[1]?.target_curr_y_value*100000000);
            total_data[1].actual_last_ym_rate = (total_data[1]?.target_last_y_value ?? 0) === 0 ? 0 : (total_data[1]?.actual_last_ym_value ?? 0) / (total_data[1]?.target_last_y_value);
            total_data[1].actual_curr_ym_value_gap = (total_data[1]?.actual_curr_ym_value ?? 0) - (total_data[1]?.actual_last_ym_value ?? 0);
            total_data[1].actual_curr_ym_rate_gap = (total_data[1]?.actual_curr_ym_rate ?? 0) - (total_data[1]?.actual_last_ym_rate ?? 0);

            total_data[2].target_last_y_value = (total_data[0]?.target_last_y_value ?? 0) === 0 ? 0 : (total_data[1]?.target_last_y_value ?? 0) / (total_data[0]?.target_last_y_value ?? 0);
            total_data[2].actual_curr_ym_value = (total_data[0]?.actual_curr_ym_value ?? 0) === 0 ? 0 : (total_data[1]?.actual_curr_ym_value ?? 0) / (total_data[0]?.actual_curr_ym_value ?? 0);
            total_data[2].actual_last_ym_value = (total_data[0]?.actual_last_ym_value ?? 0) === 0 ? 0 : (total_data[1]?.actual_last_ym_value ?? 0) / (total_data[0]?.actual_last_ym_value ?? 0);
            total_data[2].actual_curr_ym_value_gap = (total_data[2]?.actual_curr_ym_value ?? 0) - (total_data[2]?.actual_last_ym_value ?? 0);
            total_data[2].actual_curr_ym_rate_gap = (total_data[2]?.actual_curr_ym_rate ?? 0) - (total_data[2]?.actual_last_ym_rate ?? 0);
            
            //최종 데이터를 만들기 위한 function
            function createFinalData(org_data, select_data, target_data){
                const target = target_data;

                const sale_actual_curr_ym_value = select_data?.curr_sale_ym_value ?? 0;
                const sale_actual_last_ym_value = select_data?.last_sale_ym_value ?? 0;
                const sale_actual_last_y_total_value = select_data?.last_sale_y_total_value ?? 0;

                const sale_data =
                    {
                        "display_order": ++i_count,
                        "org_order": org_data.org_order,
                        "org_id": org_data.id,
                        "org_name": org_data.name,
                        "type": "매출",
                        "target_curr_y_value": target?.target_sale??0,
                        "actual_curr_ym_value": sale_actual_curr_ym_value,
                        "actual_last_ym_value": sale_actual_last_ym_value,
                        "actual_curr_ym_rate": (target?.target_sale??0) === 0 ? 0 : sale_actual_curr_ym_value / ((target?.target_sale??0)*100000000),
                        "actual_last_ym_rate": sale_actual_last_y_total_value === 0 ? 0 : sale_actual_last_ym_value / sale_actual_last_y_total_value,
                        "actual_curr_ym_value_gap": sale_actual_curr_ym_value - sale_actual_last_ym_value, // 당월 실적 - 전년 동기 실적
                        "actual_curr_ym_rate_gap": ((target?.target_sale??0) === 0 ? 0 : sale_actual_curr_ym_value / ((target?.target_sale??0)*100000000)) - (sale_actual_last_y_total_value === 0 ? 0 : sale_actual_last_ym_value / sale_actual_last_y_total_value) // 당월 진척도 - 전년 동기 진척도
                    };

                const margin_actual_curr_ym_value = select_data?.curr_margin_ym_value ?? 0;
                const margin_actual_last_ym_value = select_data?.last_margin_ym_value ?? 0;
                const margin_actual_last_y_total_value = select_data?.last_margin_y_total_value ?? 0;
                const margin_data =
                    {
                        "display_order": ++i_count,
                        "org_order": org_data.org_order,
                        "org_id": org_data.id,
                        "org_name": org_data.name,
                        "type": "마진",
                        "target_curr_y_value": target?.target_margin??0,
                        "actual_curr_ym_value": margin_actual_curr_ym_value,
                        "actual_last_ym_value": margin_actual_last_ym_value,
                        "actual_curr_ym_rate": (target?.target_margin??0) === 0 ? 0 : margin_actual_curr_ym_value / ((target?.target_margin??0) * 100000000),
                        "actual_last_ym_rate": margin_actual_last_y_total_value === 0 ? 0 : margin_actual_last_ym_value / margin_actual_last_y_total_value,
                        "actual_curr_ym_value_gap": margin_actual_curr_ym_value - margin_actual_last_ym_value, // 당월 실적 - 전년 동기 실적
                        "actual_curr_ym_rate_gap": ((target?.target_margin??0) === 0 ? 0 : margin_actual_curr_ym_value / ((target?.target_margin??0)*100000000)) - (margin_actual_last_y_total_value === 0 ? 0 : margin_actual_last_ym_value / margin_actual_last_y_total_value) // 당월 진척도 - 전년 동기 진척도
                    };
                a_data.push(sale_data, margin_data);
                
                if(org_data.name !== '기타'){
                    const margin_rate_curr = sale_actual_curr_ym_value === 0 ? 0 : margin_actual_curr_ym_value / sale_actual_curr_ym_value;
                    const margin_rate_last = sale_actual_last_ym_value === 0 ? 0 : margin_actual_last_ym_value / sale_actual_last_ym_value;
                    const margin_rate_data =
                        {
                            "display_order": ++i_count,
                            "org_order": org_data.org_order,
                            "org_id": org_data.id,
                            "org_name": org_data.name,
                            "type": "마진율",
                            "target_curr_y_value": (target?.target_margin_rate??0)/100,
                            "actual_curr_ym_value": margin_rate_curr,
                            "actual_last_ym_value": margin_rate_last,
                            "actual_curr_ym_rate": 0,
                            "actual_last_ym_rate": 0,
                            "actual_curr_ym_value_gap": margin_rate_curr - margin_rate_last,
                            "actual_curr_ym_rate_gap": 0
                        };
                    a_data.push(margin_rate_data);
                }
            }

            //최종 데이터 만들기
            let i_count = 0;
            const a_data =[];
            org_list.forEach(data=>{
                let select_data;
                if((org_tp==='account' || orgInfo.lv3_ccorg_cd === '237100') && data.org_tp !== 'delivery'){
                    select_data = a_account_pl_data.find(data2=>data2.ccorg === data.ccorg);
                }else{
                    select_data = a_pl_data.find(data2=>data2.ccorg === data.ccorg);
                }
                const select_target = target_data.find(data2=>data2.org_ccorg_cd === data.ccorg);

                createFinalData(data, select_data, select_target);// 데이터 구성을 위한 function 호출
            })

            //null 기타 추가 로직
            if(orgInfo.org_level !== 'hdqt'){
                if(pl_data?.length && ((orgInfo.org_level !== 'lv1' && orgInfo.org_level !== 'lv2' && orgInfo.lv3_ccorg_cd!=='237100') || ((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp === 'delivery'))){
                    select_null_data = a_pl_data.find(data=>!data.ccorg && (data.curr_sale_ym_value || data.last_sale_ym_value || data.curr_sale_y_total_value || data.last_sale_y_total_value || data.curr_margin_ym_value || data.last_margin_ym_value || data.curr_margin_y_total_value || data.last_margin_y_total_value)); // 값이 하나라도 있어야 데이터 구성.
                }else{
                    select_null_data = a_account_pl_data.find(data=>!data.ccorg && (data.curr_sale_ym_value || data.last_sale_ym_value || data.curr_sale_y_total_value || data.last_sale_y_total_value || data.curr_margin_ym_value || data.last_margin_ym_value || data.curr_margin_y_total_value || data.last_margin_y_total_value)); // 값이 하나라도 있어야 데이터 구성.
                }

                if(select_null_data){
                    const org_temp = {
                        "org_order": "9999999999999999",
                        "id": "9999999999999999",
                        "name": "기타"
                    };
                    createFinalData(org_temp, select_null_data);// 데이터 구성을 위한 function 호출
                }
            }

            oResult.push(...total_data);
            if (orgInfo.org_level !== 'hdqt' && orgInfo.org_level !== 'team') {
                oResult.push(...a_data);
            }

            //값이 모두0이면 빈배열 리턴
            const chk_zero = oResult.every(data=>!data.target_curr_y_value && !data.actual_curr_ym_value && !data.actual_last_ym_value );
            if(chk_zero){ return []; }

            //정렬
            const a_sort_field = [
                { field: "org_order", order: "asc" },
                { field: "display_order", order: "asc" }
            ];
            oResult = sort_array(oResult, a_sort_field);
            
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}