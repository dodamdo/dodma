const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_pl_pipeline_account', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);

            // function 호출 리턴 객체
            let aRes = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            /**
             * pl.pipeline_view [매출 장판지]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            /**
             * account 정보
             */
            const common_account = db.entities('common').account_view;

            // function 입력 파라미터 - type 값 month(월기준), deal(deal stage 기준), rodr(수주 금액 기준) 
            const { year, month, org_id, type } = req.data;
            const s_version_month = req.data.version_month
            const i_month = Number(month);
            const date_condition = month === '12' ? {'year': year, and: {month: {'>=':s_version_month}}} : {'year': year, 'month':s_version_month}
            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            // DB 쿼리 실행 (병렬)
            const [orgInfo, account_query] = await Promise.all([
                SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd']).where({ 'org_id': org_id, 'org_tag': req.data?.tag }),
                SELECT.from(common_account).columns(['biz_tp_account_cd', 'biz_tp_account_nm', 'sort_order']).where({'tag' : req.data?.tag})
            ]);
            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level+'_id';

            // 미확보 deal stage code
            let a_not_secured_data = ['Lead', 'Identified', 'Validated', 'Qualified', 'Negotiated']
            let i_index = i_month === 12? 12 : i_month+1

            /**
             * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
             */
            let org_column = ['div','hdqt'].includes(org_level) ? ['hdqt_id as id'] : ['div_id as id'];
            let org_where = ['div','hdqt'].includes(org_level) ? { 'hdqt_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'team_id': null, 'org_tag': req.data?.tag } : { 'div_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'hdqt_id': null, 'team_id': null, 'org_tag': req.data?.tag };

            // 1,2 레벨일 경우 org_tp조건 추가
            if(['lv1','lv2'].includes(org_level)){
                org_where = {...org_where,'org_tp':'account'}
            }

            // 월별
            if (type === 'month') {
                /**
                 * pl 조회 컬럼 - 입력 월 이후 월별 수주/매출 금액, 총 수주/매출 금액, 수주 건수, Account 코드
                 * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
                 */
                const pl_col_list = [
                    'biz_tp_account_cd'
                ];

                let a_sale_columns = [];
                let a_rodr_columns = [];
                let a_total_cnt_columns = [];
                for(let i=12; i>=i_index; i--){
                    pl_col_list.push(`sum(sale_m${i}_amt) as m_${i}_sale_data`)
                    pl_col_list.push(`sum(rodr_m${i}_amt) as m_${i}_rodr_data`)
                    pl_col_list.push(`sum(case when rodr_m${i}_amt = 0 then 0 else 1 end) as m_${i}_rodr_cnt`)
                    a_sale_columns.push(`sum(sale_m${i}_amt)`)
                    a_rodr_columns.push(`sum(rodr_m${i}_amt)`)
                    a_total_cnt_columns.push(`sum(case when rodr_m${i}_amt = 0 then 0 else 1 end)`)
                }

                // month 파라미터가 12 일 경우 합계 금액 0 으로 설정
                let s_total_cnt_column = i_month === 12 ? `0 as total_rodr_cnt` : `(${a_total_cnt_columns.join(' + ')}) as total_rodr_cnt`
                let s_sale_column = i_month === 12 ? `0 as sale_amount_sum` : `(${a_sale_columns.join(' + ')}) as sale_amount_sum`
                let s_rodr_column = i_month === 12 ? `0 as rodr_amount_sum` : `(${a_rodr_columns.join(' + ')}) as rodr_amount_sum`

                pl_col_list.push(s_total_cnt_column,s_sale_column,s_rodr_column)

                const pl_where_conditions = { ...date_condition, 'weekly_yn': false, 'deal_stage_cd': { in: a_not_secured_data } };
                const pl_groupBy_cols = ['biz_tp_account_cd'];

                /**
                 * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
                 * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
                 */
                let pl_column = ['div','hdqt'].includes(org_level) ? [...pl_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_col_list, 'div_id as id', 'div_name as name'];
                let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id }
                let pl_groupBy = ['div','hdqt'].includes(org_level) ? [...pl_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_groupBy_cols, 'div_id', 'div_name'];
    
                // DB 쿼리 실행 (병렬)
                const [pl_data, org_data] = await Promise.all([
                    SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                    SELECT.from(org_full_level).columns(org_column).where(org_where)
                ])
                
                // pl 데이터가 없을 경우 빈배열 return
                if(!pl_data.length){
                    return []
                }

                /**
                 * 총합데이터
                 */
                let o_total = {
                    order: { display_order: 0, item_order: 1, div_name: '합계', div_id: 'total', type: '수주', total_data: 0 },
                    sale: { display_order: 0, item_order: 2, div_name: '합계', div_id: 'total', type: '매출', total_data: 0 },
                    count: { display_order: 0, item_order: 3, div_name: '합계', div_id: 'total', type: '건수', total_data: 0 },
                }
                
                /**
                 * 데이터를 Account 코드별로 정리
                 */
                let o_result = {}
                account_query.forEach(account => {
                    // org_id 파라미터 하위 조직의 id로 이루어져있는 배열 생성
                    let a_org = [... new Set(org_data.map(org => org.id))]

                    // org_id 파라미터 하위 조직 중 Account 코드의 데이터 filter
                    let a_pl = pl_data.filter(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd && a_org.includes(pl.id))

                    if (!o_result[`${account.biz_tp_account_cd}_order`]) {
                        o_result[`${account.biz_tp_account_cd}_order`] = { display_order: account.sort_order + 1, item_order: 1, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '수주', total_data: 0 }
                        o_result[`${account.biz_tp_account_cd}_sale`] = { display_order: account.sort_order + 1, item_order: 2, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '매출', total_data: 0 }
                        o_result[`${account.biz_tp_account_cd}_cnt`] = { display_order: account.sort_order + 1, item_order: 3, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '건수', total_data: 0 }
                    }
                    for (let i = 12; i > Number(month); i--) {
                        const s_index = i.toString().padStart(2, '0')

                        let i_rodr_sum = a_pl.reduce((iSum,oData) => iSum += oData?.[`m_${i}_rodr_data`]??0,0);
                        let i_sale_sum = a_pl.reduce((iSum,oData) => iSum += oData?.[`m_${i}_sale_data`]??0,0);
                        let i_cnt_sum = a_pl.reduce((iSum,oData) => iSum += oData?.[`m_${i}_rodr_cnt`]??0,0);

                        o_result[`${account.biz_tp_account_cd}_order`][`m_${s_index}_data`] = (o_result[`${account.biz_tp_account_cd}_order`][`m_${s_index}_data`] || 0) + i_rodr_sum
                        o_result[`${account.biz_tp_account_cd}_sale`][`m_${s_index}_data`] = (o_result[`${account.biz_tp_account_cd}_sale`][`m_${s_index}_data`] || 0) + i_sale_sum
                        o_result[`${account.biz_tp_account_cd}_cnt`][`m_${s_index}_data`] = (o_result[`${account.biz_tp_account_cd}_cnt`][`m_${s_index}_data`] || 0) + i_cnt_sum
                        o_total['order'][`m_${s_index}_data`] = (o_total['order'][`m_${s_index}_data`] || 0) + i_rodr_sum
                        o_total['sale'][`m_${s_index}_data`] = (o_total['sale'][`m_${s_index}_data`] || 0) + i_sale_sum
                        o_total['count'][`m_${s_index}_data`] = (o_total['count'][`m_${s_index}_data`] || 0) + i_cnt_sum
                        o_result[`${account.biz_tp_account_cd}_order`][`total_data`] += i_rodr_sum
                        o_result[`${account.biz_tp_account_cd}_sale`][`total_data`] += i_sale_sum
                        o_result[`${account.biz_tp_account_cd}_cnt`][`total_data`] += i_cnt_sum
                        o_total['order'][`total_data`] += i_rodr_sum
                        o_total['sale'][`total_data`] += i_sale_sum
                        o_total['count'][`total_data`] += i_cnt_sum
                    }
                })

                // 객체 데이터를 배열로 변경
                let a_total = Object.values(o_total),
                    a_result = Object.values(o_result);

                aRes.push(...a_total, ...a_result);
            } else if (type === 'deal') { // Deal Stage 별
                /**
                 * pl 조회 컬럼 - deal stage별 수주/매출 금액, 총 수주/매출 금액, 수주 건수, Deal Stage 코드, Account 코드
                 * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
                 */
                let a_total_cnt_columns = [];
                let a_sale_columns = [];
                let a_rodr_columns = [];
                for(let i=12; i>=i_index; i--){
                    a_total_cnt_columns.push(`rodr_m${i}_amt`)
                    a_sale_columns.push(`sum(sale_m${i}_amt)`)
                    a_rodr_columns.push(`sum(rodr_m${i}_amt)`)
                }

                // month 파라미터가 12 일 경우 합계 데이터 0으로 설정
                let s_total_cnt_column = i_month === 12 ? `0 as total_rodr_cnt` : `count(${a_total_cnt_columns.join(' + ')}) as total_rodr_cnt`
                let s_sale_column = i_month === 12 ? `0 as sale_amount_sum` : `(${a_sale_columns.join(' + ')}) as sale_amount_sum`
                let s_rodr_column = i_month === 12 ? `0 as rodr_amount_sum` : `(${a_rodr_columns.join(' + ')}) as rodr_amount_sum`

                const pl_col_list = [
                    'biz_tp_account_cd',
                    'deal_stage_cd',
                    s_total_cnt_column,
                    s_sale_column,
                    s_rodr_column
                ];
                
                const pl_where_conditions = { ...date_condition, 'weekly_yn':false, 'deal_stage_cd': { in: a_not_secured_data }};
                const pl_groupBy_cols = ['deal_stage_cd', 'biz_tp_account_cd'];

                let pl_column = ['div','hdqt'].includes(org_level) ? [...pl_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_col_list, 'div_id as id', 'div_name as name'];
                let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id }
                let pl_groupBy = ['div','hdqt'].includes(org_level) ? [...pl_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_groupBy_cols, 'div_id', 'div_name'];
    
                // DB 쿼리 실행 (병렬)
                const [pl_data, org_data] = await Promise.all([
                    SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                    SELECT.from(org_full_level).columns(org_column).where(org_where)
                ])

                // pl 데이터가 없을 경우 빈배열 return
                if(!pl_data.length){
                    return []
                }
    
                /**
                 * 총합데이터
                 */
                let o_total = {
                    order: { display_order: 0, item_order: 1, div_name: '합계', div_id: 'total', type: '수주', not_secured_total:0 },
                    sale: { display_order: 0, item_order: 2, div_name: '합계', div_id: 'total', type: '매출', not_secured_total:0 },
                    count: { display_order: 0, item_order: 3, div_name: '합계', div_id: 'total', type: '건수', not_secured_total:0 },
                }
                
                /**
                 * 데이터를 Account 코드별로 정리
                 */
                let o_result = {}
                account_query.forEach(account => {
                    // org_id 파라미터 하위 조직의 id로 이루어진 배열 생성
                    let a_org = [... new Set(org_data.map(org => org.id))]

                    // org_id 파라미터 하위 조직 중 Account 코드의 데이터 filter
                    let a_pl = pl_data.filter(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd && a_org.includes(pl.id))
                    
                    if (!o_result[`${account.biz_tp_account_cd}_order`]) {
                        o_result[`${account.biz_tp_account_cd}_order`] = { display_order: account.sort_order+1, item_order: 1, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '수주', not_secured_total:0 }
                        o_result[`${account.biz_tp_account_cd}_sale`] = { display_order: account.sort_order+1, item_order: 2, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '매출', not_secured_total:0 }
                        o_result[`${account.biz_tp_account_cd}_count`] = { display_order: account.sort_order+1, item_order: 3, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '건수', not_secured_total:0 }
                        a_not_secured_data.forEach(code => {
                            let s_data_column = code.toLowerCase().replace('-', '_').replace(' ', '_') + '_data';
                            let pl_data = a_pl.filter(data => data.deal_stage_cd === code)
                            
                            let i_rodr_sum = pl_data.reduce((iSum,oData) => iSum += oData?.rodr_amount_sum??0,0);
                            let i_sale_sum = pl_data.reduce((iSum,oData) => iSum += oData?.sale_amount_sum??0,0);
                            let i_cnt_sum = pl_data.reduce((iSum,oData) => iSum += oData?.total_rodr_cnt??0,0);

                            o_result[`${account.biz_tp_account_cd}_order`][`${s_data_column}`] = i_rodr_sum
                            o_result[`${account.biz_tp_account_cd}_sale`][`${s_data_column}`] = i_sale_sum
                            o_result[`${account.biz_tp_account_cd}_count`][`${s_data_column}`] = i_cnt_sum
        
                            o_total[`order`][`${s_data_column}`] = (o_total[`order`][`${s_data_column}`] || 0) + i_rodr_sum
                            o_total[`sale`][`${s_data_column}`] = (o_total[`sale`][`${s_data_column}`] || 0) + i_sale_sum
                            o_total[`count`][`${s_data_column}`] = (o_total[`count`][`${s_data_column}`] || 0) + i_cnt_sum
                            o_total[`order`][`not_secured_total`] += i_rodr_sum
                            o_total[`sale`][`not_secured_total`] += i_sale_sum
                            o_total[`count`][`not_secured_total`] += i_cnt_sum
        
                            o_result[`${account.biz_tp_account_cd}_order`]['not_secured_total'] += i_rodr_sum
                            o_result[`${account.biz_tp_account_cd}_sale`]['not_secured_total'] += i_sale_sum
                            o_result[`${account.biz_tp_account_cd}_count`]['not_secured_total'] += i_cnt_sum
                        })
                    }
                })

                // 객체 데이터를 배열로 변경
                let a_total = Object.values(o_total),
                    a_result = Object.values(o_result);

                aRes.push(...a_total,...a_result);
            } else if (type === 'rodr') { // 수주금액 별
                /**
                 * pl 조회 컬럼 - 수주금액별 수주/매출 금액, 총 수주/매출 금액, 수주 건수, biz_opp_no, Account 코드
                 * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
                 */
                const pl_col_list = ['biz_opp_no','biz_tp_account_cd'];
                if(i_month !== 12){
                    let a_sale_columns = [];
                    let a_rodr_columns = [];
                    for(let i=12; i>=i_index; i--){
                        a_sale_columns.push(`sale_m${i}_amt`)
                        a_rodr_columns.push(`rodr_m${i}_amt`)
                    }
                    let s_sale_column = `(${a_sale_columns.join(' + ')})`
                    let s_rodr_column = `(${a_rodr_columns.join(' + ')})`
                    pl_col_list.push(`sum(case when ${s_rodr_column} < 100000000 then ${s_rodr_column} else 0 end) as rodr_less100mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 100000000 and ${s_rodr_column} <500000000 then ${s_rodr_column} else 0 end) as rodr_100mil_500mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 500000000 and ${s_rodr_column} <1000000000 then ${s_rodr_column} else 0 end) as rodr_500mil_1bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 1000000000 and ${s_rodr_column} <3000000000 then ${s_rodr_column} else 0 end) as rodr_1bil_3bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 3000000000 and ${s_rodr_column} <5000000000 then ${s_rodr_column} else 0 end) as rodr_3bil_5bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 5000000000 and ${s_rodr_column} <10000000000 then ${s_rodr_column} else 0 end) as rodr_5bil_10bil`)
                    pl_col_list.push(`sum(${s_rodr_column}) as rodr_total_data`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 10000000000 then ${s_rodr_column} else 0 end) as rodr_more10bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} < 100000000 then ${s_sale_column} else 0 end) as sale_less100mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 100000000 and ${s_rodr_column} <500000000 then ${s_sale_column} else 0 end) as sale_100mil_500mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 500000000 and ${s_rodr_column} <1000000000 then ${s_sale_column} else 0 end) as sale_500mil_1bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 1000000000 and ${s_rodr_column} <3000000000 then ${s_sale_column} else 0 end) as sale_1bil_3bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 3000000000 and ${s_rodr_column} <5000000000 then ${s_sale_column} else 0 end) as sale_3bil_5bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 5000000000 and ${s_rodr_column} <10000000000 then ${s_sale_column} else 0 end) as sale_5bil_10bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 10000000000 then ${s_sale_column} else 0 end) as sale_more10bil`)
                    pl_col_list.push(`sum(${s_sale_column}) as sale_total_data`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} < 100000000 then 1 else 0 end) as cnt_less100mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 100000000 and ${s_rodr_column} <500000000 then 1 else 0 end) as cnt_100mil_500mil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 500000000 and ${s_rodr_column} <1000000000 then 1 else 0 end) as cnt_500mil_1bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 1000000000 and ${s_rodr_column} <3000000000 then 1 else 0 end) as cnt_1bil_3bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 3000000000 and ${s_rodr_column} <5000000000 then 1 else 0 end) as cnt_3bil_5bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 5000000000 and ${s_rodr_column} <10000000000 then 1 else 0 end) as cnt_5bil_10bil`)
                    pl_col_list.push(`sum(case when ${s_rodr_column} >= 10000000000 then 1 else 0 end) as cnt_more10bil`)
                    pl_col_list.push(`count(${s_rodr_column}) as cnt_total_data`)
                }
                const pl_where_conditions = { ...date_condition, 'weekly_yn':false, 'deal_stage_cd': { in: a_not_secured_data } };
                const pl_groupBy_cols = ['biz_opp_no','biz_tp_account_cd']

                /**
                 * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
                 * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
                 */
                let pl_column = ['div','hdqt'].includes(org_level) ? [...pl_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_col_list, 'div_id as id', 'div_name as name'];
                let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id }
                let pl_groupBy = ['div','hdqt'].includes(org_level) ? [...pl_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_groupBy_cols, 'div_id', 'div_name'];
    
                // DB 쿼리 실행 (병렬)
                const [pl_data, org_data] = await Promise.all([
                    SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                    SELECT.from(org_full_level).columns(org_column).where(org_where)
                ])

                // pl 데이터가 없으면 빈배열 return
                if(!pl_data.length){
                    return []
                }

                // 수주금액별 데이터 
                const data_column = {
                    'total_data': 0,
                    'less100mil': 0,
                    '100mil_500mil': 0,
                    '500mil_1bil': 0,
                    '1bil_3bil': 0,
                    '3bil_5bil': 0,
                    '5bil_10bil': 0,
                    'more10bil': 0
                }

                // 수주금액별 데이터 key값으로 이루어진 배열
                let a_data_key = Object.keys(data_column)

                // 합계 데이터
                let o_total = {
                    order: { display_order: 0, item_order: 1, div_name: '합계', div_id: 'total', type: '수주', ...data_column },
                    sale: { display_order: 0, item_order: 2, div_name: '합계', div_id: 'total', type: '매출', ...data_column },
                    count: { display_order: 0, item_order: 3, div_name: '합계', div_id: 'total', type: '건수', ...data_column },
                } 
        
                let o_result = {}
                account_query.forEach(account => {
                    // org_id 파라미터 하위 조직의 id로 이루어진 배열 생성
                    let a_org = [... new Set(org_data.map(org => org.id))]

                    // org_id 파라미터 하위 조직 중 Account 코드의 데이터 filter
                    let a_pl = pl_data.filter(pl => pl.biz_tp_account_cd === account.biz_tp_account_cd && a_org.includes(pl.id))
                    if (!o_result[`${account.biz_tp_account_cd}_order`]) {
                        o_result[`${account.biz_tp_account_cd}_order`] = { display_order: account.sort_order + 1, item_order: 1, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '수주', ...data_column }
                        o_result[`${account.biz_tp_account_cd}_sale`] = { display_order: account.sort_order + 1, item_order: 2, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '매출', ...data_column }
                        o_result[`${account.biz_tp_account_cd}_count`] = { display_order: account.sort_order + 1, item_order: 3, div_name: account.biz_tp_account_nm, div_id: account.biz_tp_account_cd, type: '건수', ...data_column }
                    }

                    // 수주금액 별 데이터 추가, 합계데이터 계산
                    a_data_key.forEach(key => {
                        o_result[`${account.biz_tp_account_cd}_order`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`rodr_${key}`]??0,0);
                        o_result[`${account.biz_tp_account_cd}_sale`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`sale_${key}`]??0,0);
                        o_result[`${account.biz_tp_account_cd}_count`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`cnt_${key}`]??0,0);
                        
                        o_total.order[`${key}`] = (o_total.order[`${key}`] || 0) + o_result[`${account.biz_tp_account_cd}_order`][`${key}`]
                        o_total.sale[`${key}`] = (o_total.sale[`${key}`] || 0) + o_result[`${account.biz_tp_account_cd}_sale`][`${key}`]
                        o_total.count[`${key}`] = (o_total.count[`${key}`] || 0) + o_result[`${account.biz_tp_account_cd}_count`][`${key}`]
                    })
                })

                // 객체 데이터를 배열로 변경
                let a_total = Object.values(o_total),
                    a_result = Object.values(o_result);

                aRes.push(...a_total, ...a_result);
            } else {
                return;
            }

            /**
            * display_order, item_order기준 오름차순으로 정렬
            */
            let a_sort_field = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];

            aRes = sort_array(aRes,a_sort_field)

            return aRes
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true}
        } 
    })
}