const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
    srv.on('get_forecast_pl_pipeline_org_detail', async (req) => {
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
             * pl.pipeline_view [매출 장판지]
             * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').pipeline_view;
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터
            const { year, month, org_id, ai_flag } = req.data;
            const s_version_month = req.data.version_month
            let i_month = Number(month);
            const date_condition = month === '12' ? {'year': year, and: {month: {'>=':s_version_month}}} : {'year': year, 'month':s_version_month}

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'lv1_name', 'lv2_name', 'lv3_name', 'div_name', 'hdqt_name', 'team_name'])
                .where({ 'org_id': org_id, 'org_tag': req.data?.tag });
            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';

            // 미확보 deal stage code
            let a_not_secured_data = ['Lead', 'Identified', 'Validated', 'Qualified', 'Negotiated']

            /**
             * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
             */
            let org_column = ['div','hdqt'].includes(org_level) ? ['hdqt_id as id', 'hdqt_name as name', 'org_order', 'org_id','lv3_ccorg_cd','lv3_id','lv3_name'] : ['div_id as id', 'div_name as name', 'org_order', 'org_id','lv3_ccorg_cd','lv3_id','lv3_name'];
            let org_where = ['div','hdqt'].includes(org_level) ? { 'hdqt_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'team_id': null, 'org_tag': req.data?.tag} : { 'div_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'hdqt_id': null, 'team_id': null, 'org_tag': req.data?.tag};

            // 1,2 레벨일 경우 org_tp 조건 추가
            if(['lv1','lv2'].includes(org_level)){
                org_where = {...org_where,'org_tp':'account'}
            }

            /**
             * 월별 pl 조회 컬럼 - month 파라미터 이후 월별 수주/매출 금액
             * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
             */
            const pl_m_col_list = [];
            let a_sum_sale_columns = [];
            let a_sum_rodr_columns = [];
            let a_sale_columns = [];
            let a_rodr_columns = [];
            let i_index = i_month === 12 ? 12 : i_month + 1

            for(let i=12; i>=i_index; i--){
                pl_m_col_list.push(`sum(sale_m${i}_amt) as m_${i}_sale_data`)
                pl_m_col_list.push(`sum(rodr_m${i}_amt) as m_${i}_rodr_data`)
                pl_m_col_list.push(`sum(case when rodr_m${i}_amt = 0 then 0 else 1 end) as m_${i}_rodr_cnt`)
                a_sum_sale_columns.push(`sum(sale_m${i}_amt)`)
                a_sum_rodr_columns.push(`sum(rodr_m${i}_amt)`)
                a_sale_columns.push(`sale_m${i}_amt`)
                a_rodr_columns.push(`rodr_m${i}_amt`)
            }

            // month 파라미터가 12 일 경우 미확보데이터 0으로 설정
            let s_total_cnt_column = i_month===12 ? `0 as total_rodr_cnt` : `count(${a_rodr_columns.join(' + ')}) as total_rodr_cnt`
            let s_sum_sale_column = i_month===12 ? `0 as sale_amount_sum` : `(${a_sum_sale_columns.join(' + ')}) as sale_amount_sum`
            let s_sum_rodr_column = i_month===12 ? `0 as rodr_amount_sum` : `(${a_sum_rodr_columns.join(' + ')}) as rodr_amount_sum`
            let s_sale_column = `(${a_sale_columns.join(' + ')})`
            let s_rodr_column = `(${a_rodr_columns.join(' + ')})`

            pl_m_col_list.push(s_total_cnt_column)

            const pl_m_where_conditions = { ...date_condition, 'weekly_yn': false, 'deal_stage_cd': { in: a_not_secured_data } };
            const pl_m_groupBy_cols = [];

            /**
             * Deal Stage별 pl 조회 컬럼 - month 파라미터 이후 deal_stage_cd별 수주/매출 금액, 총 수주/매출 금액, 수주 건수
             * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
             */
            const pl_deal_col_list = [
                'deal_stage_cd',
                s_total_cnt_column,
                s_sum_sale_column, 
                s_sum_rodr_column
            ];

            let pl_deal_where_conditions = { ...date_condition, 'weekly_yn': false, 'deal_stage_cd': { in: a_not_secured_data } };
            
            const pl_deal_groupBy_cols = ['deal_stage_cd'];

            /**
             * 수주 금액별 pl 조회 컬럼 - month 파라미터 이후 수주금액별 수주/매출 금액, 총 수주/매출 금액, 수주 건수
             * 조회 조건 - 년도, 데이터 속성 D(Deal), SFDC 일간/주간 데이터 배치여부
             */
            const pl_col_list = ['biz_opp_no'];
            if(i_month !== 12){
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
            const pl_where_conditions = { ...date_condition, 'weekly_yn': false, 'deal_stage_cd': { in: a_not_secured_data } };
            const pl_groupBy_cols = ['biz_opp_no'];

            /**
             * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
             * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
             */
            let pl_column = !org_level.includes("lv") ? [...pl_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_col_list, 'div_id as id', 'div_name as name'];
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            let pl_groupBy = !org_level.includes("lv") ? [...pl_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_groupBy_cols, 'div_id', 'div_name'];

            let pl_m_column = !org_level.includes("lv") ? [...pl_m_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_m_col_list, 'div_id as id', 'div_name as name'];
            let pl_m_where = org_level === 'lv1' ? pl_m_where_conditions : { ...pl_m_where_conditions, [org_col_nm]: org_id }
            let pl_m_groupBy = !org_level.includes("lv") ? [...pl_m_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_m_groupBy_cols, 'div_id', 'div_name'];

            let pl_deal_column = !org_level.includes("lv") ? [...pl_deal_col_list, 'hdqt_id as id', 'hdqt_name as name'] : [...pl_deal_col_list, 'div_id as id', 'div_name as name'];
            let pl_deal_where = org_level === 'lv1' ? pl_deal_where_conditions : { ...pl_deal_where_conditions, [org_col_nm]: org_id }
            let pl_deal_groupBy = !org_level.includes("lv") ? [...pl_deal_groupBy_cols, 'hdqt_id', 'hdqt_name'] : [...pl_deal_groupBy_cols, 'div_id', 'div_name'];

            // DB 쿼리 실행 (병렬)
            const [pl_m_data, pl_deal_data, pl_data, org_data] = await Promise.all([
                SELECT.from(pl_view).columns(pl_m_column).where(pl_m_where).groupBy(...pl_m_groupBy),
                SELECT.from(pl_view).columns(pl_deal_column).where(pl_deal_where).groupBy(...pl_deal_groupBy),
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(org_full_level).columns(org_column).where(org_where).orderBy('org_order')
            ])

            // pl 데이터가 없을 경우 조직정보 하위 조직 데이터 외 나머지는 빈배열 return 
            if(!pl_m_data.length && !pl_deal_data.length && !pl_data.length){
                let a_org = []
                org_data.forEach(org => {
                    a_org.push({org_name: org.name, org_id: org.id})
                })
                return { org: a_org, month: [], deal: [], rodr: [] }
            }


            let o_result = { org: [], month: {}, deal: {}, rodr: {} }
            
            // 수주금액별 컬럼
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
            let a_data_key = Object.keys(data_column)

            // pl 월별, 수주금액별, deal stage별 데이터를 조직에 따라 정리
            org_data.forEach(org => {
                // 조직 정보 추가
                o_result['org'].push({ org_name: org.name, org_id: org.id })

                // 조직의 pl 월별, 수주금액별, deal stage별 데이터 => 데이터가 없을 경우 데이터 추가 안함
                let o_m_pl = pl_m_data.find(pl => pl.id === org.id);
                let a_deal_pl = pl_deal_data.filter(pl => pl.id === org.id);
                let a_pl = pl_data.filter(pl => pl.id === org.id)

                // 월별데이터가 있거나, ai_flag가 true일 경우
                if(!!ai_flag || !!o_m_pl){
                    if (!o_result['month'][`${org.id}_order`]) {
                        o_result['month'][`${org.id}_order`] = { display_order: (org?.org_order ?? 0), item_order: 1, org_name: org.name, org_id: org.id, type: '수주', total_data: 0 }
                        o_result['month'][`${org.id}_sale`] = { display_order: (org?.org_order ?? 0), item_order: 2, org_name: org.name, org_id: org.id, type: '매출', total_data: 0 }
                        o_result['month'][`${org.id}_cnt`] = { display_order: (org?.org_order ?? 0), item_order: 3, org_name: org.name, org_id: org.id, type: '건수', total_data: 0 }
                    }
                    if(i_month !== 12){
                        for (let i = 12; i >= i_index; i--) {
                            const s_index = i.toString().padStart(2, '0')
                            o_result['month'][`${org.id}_order`][`m_${s_index}_data`] = (o_m_pl?.[`m_${i}_rodr_data`] ?? 0)
                            o_result['month'][`${org.id}_sale`][`m_${s_index}_data`] = (o_m_pl?.[`m_${i}_sale_data`] ?? 0)
                            o_result['month'][`${org.id}_cnt`][`m_${s_index}_data`] = (o_m_pl?.[`m_${i}_rodr_cnt`] ?? 0)
                            o_result['month'][`${org.id}_order`]['total_data'] += o_result['month'][`${org.id}_order`][`m_${s_index}_data`]
                            o_result['month'][`${org.id}_sale`]['total_data'] += o_result['month'][`${org.id}_sale`][`m_${s_index}_data`]
                            o_result['month'][`${org.id}_cnt`]['total_data'] += o_result['month'][`${org.id}_cnt`][`m_${s_index}_data`]
                        }
                    }else{
                        o_result['month'][`${org.id}_order`]['total_data'] = 0
                        o_result['month'][`${org.id}_sale`]['total_data'] = 0
                        o_result['month'][`${org.id}_cnt`]['total_data'] = 0
                    }
                }

                // Deal Stage별 데이터가 있거나, ai_flag가 true일 경우
                if(!!ai_flag || !!a_deal_pl.length){
                    if (!o_result['deal'][`${org.id}_order`]) {
                        o_result['deal'][`${org.id}_order`] = { display_order: (org?.org_order ?? 0), item_order: 1, org_name: org.name, org_id: org.id, type: '수주', not_secured_total: 0 }
                        o_result['deal'][`${org.id}_sale`] = { display_order: (org?.org_order ?? 0), item_order: 2, org_name: org.name, org_id: org.id, type: '매출', not_secured_total: 0 }
                        o_result['deal'][`${org.id}_cnt`] = { display_order: (org?.org_order ?? 0), item_order: 3, org_name: org.name, org_id: org.id, type: '건수', not_secured_total: 0 }
                    }
                    a_not_secured_data.forEach(code => {
                        let s_data_column = code.toLowerCase().replace('-', '_').replace(' ', '_') + '_data';
                        const o_deal_pl = a_deal_pl.find(pl => pl.deal_stage_cd === code);
                        if (o_deal_pl) {
                            o_result['deal'][`${org.id}_order`][`${s_data_column}`] = o_deal_pl?.rodr_amount_sum ?? 0
                            o_result['deal'][`${org.id}_sale`][`${s_data_column}`] = o_deal_pl?.sale_amount_sum ?? 0
                            o_result['deal'][`${org.id}_cnt`][`${s_data_column}`] = o_deal_pl?.total_rodr_cnt ?? 0
                            o_result['deal'][`${org.id}_order`]['not_secured_total'] += o_deal_pl?.rodr_amount_sum ?? 0
                            o_result['deal'][`${org.id}_sale`]['not_secured_total'] += o_deal_pl?.sale_amount_sum ?? 0
                            o_result['deal'][`${org.id}_cnt`]['not_secured_total'] += o_deal_pl?.total_rodr_cnt ?? 0
                        } else {
                            o_result['deal'][`${org.id}_order`][`${s_data_column}`] = 0
                            o_result['deal'][`${org.id}_sale`][`${s_data_column}`] = 0
                            o_result['deal'][`${org.id}_cnt`][`${s_data_column}`] = 0
                        }
                    })
                }

                // 수주금액별 데이터가 있거나, ai_flag가 true일 경우
                if(!!ai_flag || !!a_pl.length){
                    if (!o_result['rodr'][`${org.id}_order`]) {
                        o_result['rodr'][`${org.id}_order`] = { display_order: (org?.org_order ?? 0), item_order: 1, org_name: org.name, org_id: org.id, type: '수주', total_data: 0, ...data_column }
                        o_result['rodr'][`${org.id}_sale`] = { display_order: (org?.org_order ?? 0), item_order: 2, org_name: org.name, org_id: org.id, type: '매출', total_data: 0, ...data_column }
                        o_result['rodr'][`${org.id}_cnt`] = { display_order: (org?.org_order ?? 0), item_order: 3, org_name: org.name, org_id: org.id, type: '건수', total_data: 0, ...data_column }
                    }
                    a_data_key.forEach(key => {
                        o_result['rodr'][`${org.id}_order`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`rodr_${key}`]??0,0);
                        o_result['rodr'][`${org.id}_sale`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`sale_${key}`]??0,0);
                        o_result['rodr'][`${org.id}_cnt`][`${key}`] = a_pl.reduce((iSum,oData) => iSum += oData?.[`cnt_${key}`]??0,0);
                    })
                }
            })

            let a_org = o_result['org']

            // 월별, deal stage별, 수주금액별 객체 데이터를 배열로 변경
            let a_month = Object.values(o_result['month']);
            let a_deal = Object.values(o_result['deal']);
            let a_rodr = Object.values(o_result['rodr']);

            aRes.push({ org: a_org, month: a_month, deal: a_deal, rodr: a_rodr });

            if (typeof type !== "undefined"){
                return aRes[0][type];
            }
            else {
                return aRes;
            }
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}