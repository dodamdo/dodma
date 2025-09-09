const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_forecast_pl_sale_margin_org_detail', async (req) => {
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
             * pl.wideview_org_view [실적]
             */
            const pl_org_view = db.entities('pl').wideview_org_view;
            const pl_account_view = db.entities('pl').wideview_account_org_view;
            
            /**
             * common.org_full_level_view [조직정보]
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // function 입력 파라미터
            const { year, month, org_id, org_tp, display_type } = req.data;
            const s_version_month = req.data.version_month
            const last_year = (Number(year) - 1).toString();
            const date_condition = month === '12' ? {'year': last_year,or: {'year': year, and: {month: {'>=':s_version_month}}}} : {'year': last_year,or: {'year': year, and: {month: s_version_month}}}

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'lv3_ccorg_cd', 'org_name'])
                .where({'org_id': org_id, 'org_tag': req.data?.tag});

            if (!orgInfo) return '조직 조회 실패';

            let org_level = orgInfo.org_level;
            let org_col_nm = org_level + '_id';
            let org_ccorg_cd = orgInfo.org_ccorg_cd;

            // org_tp에 따른 조회 view 변경
            let pl_view = pl_org_view
            if(org_tp === 'account'){
                pl_view = pl_account_view
            }

            /**
             * pl 조회 컬럼 - 년도, 확보/미확보/추정 매출, 마진
             * 조회 조건 - 년도
             */
            let pl_col_list = [
                'year','org_tp',
                `sum(sale_year_amt) as secured_sale`,
                `sum(margin_year_amt) as secured_margin`,
                'sum(sfdc_sale_year_amt) as not_secured_sale',
                'sum(sfdc_margin_year_amt) as not_secured_margin',
                '(sum(sale_year_amt)+sum(sfdc_sale_year_amt)) as forecast_sale',
                '(sum(margin_year_amt)+sum(sfdc_margin_year_amt)) as forecast_margin'];
            // const pl_where_conditions = { ...date_condition};
            const pl_where_conditions = { ...date_condition};
            const pl_groupBy_cols = ['year', 'org_tp'];

            // 월 파라미터가 있는 경우 실적, 확보 추정 컬럼 추가
            if (month) {
                let aActualSale = [], aForecastSale = [], aActualMargin = [], aForecastMargin = [];
                for (let i = 1; i <= 12; i++) {
                    // 마감월 이전
                    if (i <= Number(month)) {
                        aActualSale.push(`sale_m${i}_amt`);
                        aActualMargin.push(`margin_m${i}_amt`);
                    } else {    // 마감월 이후
                        aForecastSale.push(`sale_m${i}_amt`);
                        aForecastMargin.push(`margin_m${i}_amt`);
                    }
                }

                // pl 컬럼에 네 개 컬럼(실적 및 확보 추정) 추가
                pl_col_list.push(
                    `sum(${aActualSale.join(" + ")}) as secured_actual_sale`,
                    `sum(${aActualMargin.join(" + ")}) as secured_actual_margin`
                );

                // month 파라미터가 12월이 아닐 경우 확보 추정 컬럼 추가
                if(Number(month) !== 12){
                    pl_col_list.push(`sum(${aForecastSale.join(" + ")}) as secured_forecast_sale`,`sum(${aForecastMargin.join(" + ")}) as secured_forecast_margin`)
                }
            }

            /**
             * 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
             * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
             */
            let pl_column = ['div','hdqt'].includes(org_level) ? [...pl_col_list, 'hdqt_ccorg_cd as ccorg_cd', 'hdqt_name as name'] : [...pl_col_list, 'div_ccorg_cd as ccorg_cd', 'div_name as name'];
            let pl_where = org_level === 'lv1' ? pl_where_conditions : { [org_col_nm]: org_id, and: {...pl_where_conditions} }
            let pl_groupBy = ['div','hdqt'].includes(org_level) ? [...pl_groupBy_cols, 'hdqt_ccorg_cd', 'hdqt_name'] : [...pl_groupBy_cols, 'div_ccorg_cd', 'div_name'];
            
            /**
             * 부문, 본부 레벨 조회일 경우, 본부별로 조회, 그 외 부문별로 조회
             */
            let org_column = ['div','hdqt'].includes(org_level) ? ['hdqt_ccorg_cd as ccorg_cd', 'hdqt_name as name', 'org_order', 'org_id','lv3_ccorg_cd','lv3_id','lv3_name'] : ['div_ccorg_cd as ccorg_cd', 'div_name as name', 'org_order', 'org_id','lv3_ccorg_cd','lv3_id','lv3_name'];
            let org_where = ['div','hdqt'].includes(org_level) ? { 'hdqt_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'team_id': null, 'org_tag': req.data?.tag } : { 'div_id': { '!=': null }, and: { [org_col_nm]: org_id }, 'hdqt_id': null, 'team_id': null, 'org_tag': req.data?.tag };

            // 1,2,3레벨이고 입력파라미터의 org_tp의 값이 있을 경우 조직 조회 조건에 org_tp추가
            if(!!org_tp && org_col_nm.includes('lv')){
                org_where = {...org_where, 'org_tp': org_tp}
            }

            // org_tp가 delivery이고, 조직정보가 1,2레벨일 경우 pl 조회 조건에 org_tp추가
            // if(org_tp === 'delivery' && (['lv1','lv2'].includes(org_level))){
            //     pl_where = {...pl_where, 'org_tp': 'delivery'}
            // }

            const s_etc_column = pl_col_list.join(', ')
            let s_etc_sql = `select ${s_etc_column} from pl_wideview_view where ${org_col_nm}='${org_id}' and rodr_div_ccorg_cd in (select ccorg_cd from common_org_type where org_tp='delivery') and src_type <> 'WA'`
            // month에 따라서 year, month조건 변경
            if(month === '12'){
                s_etc_sql += ` and (year = '${last_year}' or (year = '${year}' and month >= '${s_version_month}'))`
            }else{
                s_etc_sql += ` and (year = '${last_year}' or (year = '${year}' and month = '${s_version_month}'))`
            }
            s_etc_sql += ' group by year, org_tp'

            // DB 쿼리 실행 (병렬)
            const [query, account_etc_data, org_data, target_query] = await Promise.all([
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                cds.run(s_etc_sql),
                SELECT.from(org_full_level).columns(org_column).where(org_where),
                get_org_target(req,year,['A01','A03'],'org') // function에 있는 핸들러를 통해서 필요한 목표값 불러옴 [ex) A01 = '매출']
            ]);

            // display_typr이 chart가 아니고 pl 데이터가 없을경우 빈배열 return 
            if(display_type !== 'chart' && !query.length){
                return []
            }

            let o_total = {sale:{},margin:{},margin_rate:{}}
            let o_etc = {sale:{},margin:{}}
            let o_result = {};
            
            // org_id 파라미터 조직의 레벨과 org_tp 파라미터에 따라서 달라지는 기타데이터 filter조건을 위해 필료한 flag 
            let b_delivery = org_tp === 'delivery' && (['lv1','lv2'].includes(org_level))

            /**
             * 데이터를 년도별로 filter
             */
            const curr_pl = query.filter(o_pl => o_pl.year === year),
                last_pl = query.filter(o_pl => o_pl.year === last_year);

            const curr_etc_pl = b_delivery ? curr_pl.filter(pl => !pl.ccorg_cd || pl.org_tp !== 'delivery') : curr_pl.filter(pl => !pl.ccorg_cd),
                  last_etc_pl = b_delivery ? last_pl.filter(pl => !pl.ccorg_cd || pl.org_tp !== 'delivery') : last_pl.filter(pl => !pl.ccorg_cd);
            
            if(['lv1','lv2'].includes(org_level) && org_tp === 'account'){
                const curr_account_etc_pl = account_etc_data.find(etc => etc.YEAR === year),
                    last_account_etc_pl = account_etc_data.find(etc => etc.YEAR === last_year)
                    
                let a_account_etc_col_keys = Object.keys(curr_account_etc_pl)

                let o_curr_temp = {}
                let o_last_temp = {}
                a_account_etc_col_keys.forEach(key => {
                    o_curr_temp[`${key.toLowerCase()}`] = key === 'YEAR' ? curr_account_etc_pl?.[`${key}`]?? year : Number(curr_account_etc_pl?.[`${key}`]??0)
                    o_last_temp[`${key.toLowerCase()}`] = key === 'YEAR' ? last_account_etc_pl?.[`${key}`]?? last_year : Number(last_account_etc_pl?.[`${key}`]??0)
                })
                curr_pl.push(o_curr_temp)
                curr_etc_pl.push(o_curr_temp)
                last_pl.push(o_last_temp)
                last_etc_pl.push(o_last_temp)
            }

            // 조직정보의 목표값, 전년도 매출, 마진 추정값 계산
            let o_total_target = target_query.find(target => target.org_ccorg_cd === org_ccorg_cd)
            let i_last_forecast_sale = last_pl.reduce((iSum, oData) => iSum += oData.forecast_sale, 0)
            let i_last_forecast_margin = last_pl.reduce((iSum, oData) => iSum += oData.forecast_margin, 0)
            let i_last_etc_forecast_sale = last_etc_pl.reduce((iSum, oData) => iSum += oData.forecast_sale, 0)
            let i_last_etc_forecast_margin = last_etc_pl.reduce((iSum, oData) => iSum += oData.forecast_margin, 0)

            // 조직정보의 레벨과 org_tp파라미터에 따른 합계 설정
            let s_total = ['lv1','lv2'].includes(org_level) ? org_tp === 'account' ? 'Biz 합계' : 'Service 합계' : '합계';

            /**
             * 총합데이터
             */
            o_total['sale'] = { "display_order": 0, "item_order": 1, "type": "매출", "org_name": s_total, "org_id": 'total' }
            o_total['margin'] = { "display_order": 0, "item_order": 2, "type": "마진", "org_name": s_total, "org_id": 'total' }
            o_total['margin_rate'] = { "display_order": 0, "item_order": 3, "type": "마진율", "org_name": s_total, "org_id": 'total' }
            
            // month 파라미터가 있는 경우 실적 및 확보 추정 계산
            if (month) {
                o_total[`sale`]['secured_actual_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_actual_sale, 0)
                o_total[`margin`]['secured_actual_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_actual_margin, 0)
                o_total[`sale`]['secured_forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_forecast_sale, 0)
                o_total[`margin`]['secured_forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_forecast_margin, 0)
                o_total[`margin_rate`]['secured_actual_value'] = o_total[`sale`]['secured_actual_value'] === 0 ? 0 : o_total[`margin`]['secured_actual_value']/o_total[`sale`]['secured_actual_value']
                o_total[`margin_rate`]['secured_forecast_value'] = o_total[`sale`]['secured_forecast_value'] === 0 ? 0 : o_total[`margin`]['secured_forecast_value']/o_total[`sale`]['secured_forecast_value']
            }

            
            // 매출
            o_total[`sale`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_total[`sale`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_total[`sale`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.forecast_sale, 0)
            o_total[`sale`]['plan_ratio'] = o_total[`sale`]['forecast_value'] - ((o_total_target?.target_sale??0) * 100000000)
            o_total[`sale`]['yoy'] = o_total[`sale`]['forecast_value'] - i_last_forecast_sale
            
            // 마진
            o_total[`margin`]['secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.secured_margin, 0)
            o_total[`margin`]['not_secured_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.not_secured_margin, 0)
            o_total[`margin`]['forecast_value'] = curr_pl.reduce((iSum, oData) => iSum += oData.forecast_margin, 0)
            o_total[`margin`]['plan_ratio'] = o_total[`margin`]['forecast_value'] - ((o_total_target?.target_margin??0) * 100000000)
            o_total[`margin`]['yoy'] = o_total[`margin`]['forecast_value'] - i_last_forecast_margin
            
            // 마진율
            o_total[`margin_rate`]['secured_value'] = o_total[`sale`]['secured_value'] === 0 ? 0 : o_total[`margin`]['secured_value']/o_total[`sale`]['secured_value']
            o_total[`margin_rate`]['not_secured_value'] = o_total[`sale`]['not_secured_value'] === 0 ? 0 : o_total[`margin`]['not_secured_value']/o_total[`sale`]['not_secured_value']
            o_total[`margin_rate`]['forecast_value'] = o_total[`sale`]['forecast_value'] === 0 ? 0 : o_total[`margin`]['forecast_value']/o_total[`sale`]['forecast_value']
            o_total[`margin_rate`]['plan_ratio'] = o_total[`margin_rate`]['forecast_value'] - ((o_total_target?.target_sale??0) === 0 ? 0 : (o_total_target?.target_margin??0)/(o_total_target.target_sale))
            o_total[`margin_rate`]['yoy'] = o_total[`margin_rate`]['forecast_value'] - (i_last_forecast_sale === 0 ? 0 : i_last_forecast_margin/i_last_forecast_sale)

            /**
             * 기타데이터
             */
            o_etc['sale'] = { "display_order": curr_pl.length, "item_order": 1, "type": "매출", "org_name": '기타', "org_id": 'etc' }
            o_etc['margin'] = { "display_order": curr_pl.length, "item_order": 2, "type": "마진", "org_name": '기타', "org_id": 'etc' }
            
            // month 파라미터가 있는 경우 실적 및 확보 추정 계산
            if (month) {
                o_etc[`sale`]['secured_actual_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_actual_sale, 0)
                o_etc[`margin`]['secured_actual_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_actual_margin, 0)
                o_etc[`sale`]['secured_forecast_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_forecast_sale, 0)
                o_etc[`margin`]['secured_forecast_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_forecast_margin, 0)
            }

            
            // 매출
            o_etc[`sale`]['secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_sale, 0)
            o_etc[`sale`]['not_secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.not_secured_sale, 0)
            o_etc[`sale`]['forecast_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.forecast_sale, 0)
            o_etc[`sale`]['plan_ratio'] = o_etc[`sale`]['forecast_value']
            o_etc[`sale`]['yoy'] = o_etc[`sale`]['forecast_value'] - i_last_etc_forecast_sale
            
            // 마진
            o_etc[`margin`]['secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.secured_margin, 0)
            o_etc[`margin`]['not_secured_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.not_secured_margin, 0)
            o_etc[`margin`]['forecast_value'] = curr_etc_pl.reduce((iSum, oData) => iSum += oData.forecast_margin, 0)
            o_etc[`margin`]['plan_ratio'] = o_etc[`margin`]['forecast_value']
            o_etc[`margin`]['yoy'] = o_etc[`margin`]['forecast_value'] - i_last_etc_forecast_margin

            /**
            * 년도별로 분류한 데이터를 조직별로 정리
            */
            org_data.forEach(org => {
                let o_pl = curr_pl.find(pl => pl.ccorg_cd === org.ccorg_cd);
                let o_last_pl = last_pl.find(pl => pl.ccorg_cd === org.ccorg_cd);
                let o_target = target_query.find(target => target.org_ccorg_cd === org.ccorg_cd)
                // 조직정보가 1,2 레벨이고, org.lv3_ccorg_cd이 610000인 Ackerton Partners인 데이터
                if(['lv1','lv2'].includes(org_level) && org.lv3_ccorg_cd === '610000'){
                    if (!o_result[`${org.lv3_ccorg_cd}_sale`]) {
                        o_result[`${org.lv3_ccorg_cd}_sale`] = {
                            "display_order": org.org_order,
                            "item_order": 1,
                            "type": "매출",
                            "org_name": org.lv3_name,
                            "org_id": org.lv3_id,
                            "secured_value" : 0,
                            "not_secured_value" : 0,
                            "secured_actual_value" : 0,
                            "secured_forecast_value" : 0,
                            "forecast_value" : 0,
                            "last_forecast_value" : 0,
                            "plan_ratio" : 0,
                            "yoy" : 0,
                        }
                        o_result[`${org.lv3_ccorg_cd}_margin`] = {
                            "display_order": org.org_order,
                            "item_order": 2,
                            "type": "마진",
                            "org_name": org.lv3_name,
                            "org_id": org.lv3_id,
                            "secured_value" : 0,
                            "not_secured_value" : 0,
                            "secured_actual_value" : 0,
                            "secured_forecast_value" : 0,
                            "forecast_value" : 0,
                            "last_forecast_value" : 0,
                            "plan_ratio" : 0,
                            "yoy" : 0,
                        }
                        o_result[`${org.lv3_ccorg_cd}_margin_rate`] = {
                            "display_order": org.org_order,
                            "item_order": 3,
                            "type": "마진율",
                            "org_name": org.lv3_name,
                            "org_id": org.lv3_id
                        }
                    }
                    
                    // month 파라미터가 있는 경우 실적 및 확보 추정 계산
                    if (month) {
                        o_result[`${org.lv3_ccorg_cd}_sale`]['secured_actual_value'] += (o_pl?.secured_actual_sale ?? 0)
                        o_result[`${org.lv3_ccorg_cd}_margin`]['secured_actual_value'] += (o_pl?.secured_actual_margin ?? 0)
                        o_result[`${org.lv3_ccorg_cd}_sale`]['secured_forecast_value'] += (o_pl?.secured_forecast_sale ?? 0)
                        o_result[`${org.lv3_ccorg_cd}_margin`]['secured_forecast_value'] += (o_pl?.secured_forecast_margin ?? 0)
                    }

                    // 매출
                    o_result[`${org.lv3_ccorg_cd}_sale`]['secured_value'] += (o_pl?.secured_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['not_secured_value'] += (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['forecast_value'] += (o_pl?.forecast_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['last_forecast_value'] += (o_last_pl?.forecast_sale ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['plan_ratio'] = o_result[`${org.lv3_ccorg_cd}_sale`]['forecast_value'] - ((o_target?.target_sale ?? 0) * 100000000)
                    o_result[`${org.lv3_ccorg_cd}_sale`]['yoy'] = o_result[`${org.lv3_ccorg_cd}_sale`]['forecast_value'] - o_result[`${org.lv3_ccorg_cd}_sale`]['last_forecast_value']

                    // 마진
                    o_result[`${org.lv3_ccorg_cd}_margin`]['secured_value'] += (o_pl?.secured_margin ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_margin`]['not_secured_value'] += (o_pl?.not_secured_margin ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_margin`]['forecast_value'] += (o_pl?.forecast_margin ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_margin`]['last_forecast_value'] += (o_last_pl?.forecast_margin ?? 0)
                    o_result[`${org.lv3_ccorg_cd}_margin`]['plan_ratio'] = o_result[`${org.lv3_ccorg_cd}_margin`]['forecast_value'] - ((o_target?.target_margin ?? 0) * 100000000)
                    o_result[`${org.lv3_ccorg_cd}_margin`]['yoy'] = o_result[`${org.lv3_ccorg_cd}_margin`]['forecast_value'] - o_result[`${org.lv3_ccorg_cd}_margin`]['last_forecast_value']
                }else{
                    // org의 3레벨이 Ackerton Partners가 아닌 데이터
                    if (!o_result[`${org.ccorg_cd}_sale`]) {
                        o_result[`${org.ccorg_cd}_sale`] = {
                            "display_order": org.org_order,
                            "item_order": 1,
                            "type": "매출",
                            "org_name": org.name,
                            "org_id": org.org_id
                        }
                        o_result[`${org.ccorg_cd}_margin`] = {
                            "display_order": org.org_order,
                            "item_order": 2,
                            "type": "마진",
                            "org_name": org.name,
                            "org_id": org.org_id
                        }
                        o_result[`${org.ccorg_cd}_margin_rate`] = {
                            "display_order": org.org_order,
                            "item_order": 3,
                            "type": "마진율",
                            "org_name": org.name,
                            "org_id": org.org_id
                        }
                    }

                    // month 파라미터가 있는 경우 실적 및 확보 추정 계산
                    if (month) {
                        o_result[`${org.ccorg_cd}_sale`]['secured_actual_value'] = (o_pl?.secured_actual_sale ?? 0)
                        o_result[`${org.ccorg_cd}_margin`]['secured_actual_value'] = (o_pl?.secured_actual_margin ?? 0)
                        o_result[`${org.ccorg_cd}_sale`]['secured_forecast_value'] = (o_pl?.secured_forecast_sale ?? 0)
                        o_result[`${org.ccorg_cd}_margin`]['secured_forecast_value'] = (o_pl?.secured_forecast_margin ?? 0)
                        o_result[`${org.ccorg_cd}_margin_rate`]['secured_actual_value'] = o_result[`${org.ccorg_cd}_sale`]['secured_actual_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['secured_actual_value']/o_result[`${org.ccorg_cd}_sale`]['secured_actual_value']
                        o_result[`${org.ccorg_cd}_margin_rate`]['secured_forecast_value'] = o_result[`${org.ccorg_cd}_sale`]['secured_forecast_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['secured_forecast_value']/o_result[`${org.ccorg_cd}_sale`]['secured_forecast_value']
                    }

                    // 매출
                    o_result[`${org.ccorg_cd}_sale`]['secured_value'] = (o_pl?.secured_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['not_secured_value'] = (o_pl?.not_secured_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['forecast_value'] = (o_pl?.forecast_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['last_forecast_value'] = (o_last_pl?.forecast_sale ?? 0)
                    o_result[`${org.ccorg_cd}_sale`]['plan_ratio'] = o_result[`${org.ccorg_cd}_sale`]['forecast_value'] - ((o_target?.target_sale ?? 0) * 100000000)
                    o_result[`${org.ccorg_cd}_sale`]['yoy'] = o_result[`${org.ccorg_cd}_sale`]['forecast_value'] - o_result[`${org.ccorg_cd}_sale`]['last_forecast_value']

                    // 마진
                    o_result[`${org.ccorg_cd}_margin`]['secured_value'] = (o_pl?.secured_margin ?? 0)
                    o_result[`${org.ccorg_cd}_margin`]['not_secured_value'] = (o_pl?.not_secured_margin ?? 0)
                    o_result[`${org.ccorg_cd}_margin`]['forecast_value'] = (o_pl?.forecast_margin ?? 0)
                    o_result[`${org.ccorg_cd}_margin`]['last_forecast_value'] = (o_last_pl?.forecast_margin ?? 0)
                    o_result[`${org.ccorg_cd}_margin`]['plan_ratio'] = o_result[`${org.ccorg_cd}_margin`]['forecast_value'] - ((o_target?.target_margin ?? 0) * 100000000)
                    o_result[`${org.ccorg_cd}_margin`]['yoy'] = o_result[`${org.ccorg_cd}_margin`]['forecast_value'] - o_result[`${org.ccorg_cd}_margin`]['last_forecast_value']

                    // 마진율
                    o_result[`${org.ccorg_cd}_margin_rate`]['secured_value'] = o_result[`${org.ccorg_cd}_sale`]['secured_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['secured_value']/o_result[`${org.ccorg_cd}_sale`]['secured_value']
                    o_result[`${org.ccorg_cd}_margin_rate`]['not_secured_value'] = o_result[`${org.ccorg_cd}_sale`]['not_secured_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['not_secured_value']/o_result[`${org.ccorg_cd}_sale`]['not_secured_value']
                    o_result[`${org.ccorg_cd}_margin_rate`]['forecast_value'] = o_result[`${org.ccorg_cd}_sale`]['forecast_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['forecast_value']/o_result[`${org.ccorg_cd}_sale`]['forecast_value']
                    o_result[`${org.ccorg_cd}_margin_rate`]['last_forecast_value'] = o_result[`${org.ccorg_cd}_sale`]['last_forecast_value'] === 0 ? 0 : o_result[`${org.ccorg_cd}_margin`]['last_forecast_value']/o_result[`${org.ccorg_cd}_sale`]['last_forecast_value']
                    o_result[`${org.ccorg_cd}_margin_rate`]['plan_ratio'] = o_result[`${org.ccorg_cd}_margin_rate`]['forecast_value'] - ((o_target?.target_sale ?? 0) === 0 ? 0 : (o_target?.target_margin ?? 0)/o_target.target_sale)
                    o_result[`${org.ccorg_cd}_margin_rate`]['yoy'] = o_result[`${org.ccorg_cd}_margin_rate`]['forecast_value'] - o_result[`${org.ccorg_cd}_margin_rate`]['last_forecast_value']
                }
            })
            if(['lv1','lv2'].includes(org_level)){
                if(o_result[`610000_sale`]){
                    let o_target = target_query.find(target => target.org_ccorg_cd === '610000')
                    // 마진율
                    o_result[`610000_margin_rate`]['secured_value'] = o_result[`610000_sale`]['secured_value'] === 0 ? 0 : o_result[`610000_margin`]['secured_value']/o_result[`610000_sale`]['secured_value']
                    o_result[`610000_margin_rate`]['not_secured_value'] = o_result[`610000_sale`]['not_secured_value'] === 0 ? 0 : o_result[`610000_margin`]['not_secured_value']/o_result[`610000_sale`]['not_secured_value']
                    o_result[`610000_margin_rate`]['forecast_value'] = o_result[`610000_sale`]['forecast_value'] === 0 ? 0 : o_result[`610000_margin`]['forecast_value']/o_result[`610000_sale`]['forecast_value']
                    o_result[`610000_margin_rate`]['last_forecast_value'] = o_result[`610000_sale`]['last_forecast_value'] === 0 ? 0 : o_result[`610000_margin`]['last_forecast_value']/o_result[`610000_sale`]['last_forecast_value']
                    o_result[`610000_margin_rate`]['plan_ratio'] = o_result[`610000_margin_rate`]['forecast_value'] - ((o_target?.target_sale ?? 0) === 0 ? 0 : (o_target?.target_margin ?? 0)/o_target.target_sale)
                    o_result[`610000_margin_rate`]['yoy'] = o_result[`610000_margin_rate`]['forecast_value'] - o_result[`610000_margin_rate`]['last_forecast_value']
                    
                    // month 파라미터가 있는 경우 실적 및 확보 추정 계산
                    if (month) {
                        o_result[`610000_margin_rate`]['secured_actual_value'] = o_result[`610000_sale`]['secured_actual_value'] === 0 ? 0 : o_result[`610000_margin`]['secured_actual_value']/o_result[`610000_sale`]['secured_actual_value']
                        o_result[`610000_margin_rate`]['secured_forecast_value'] = o_result[`610000_sale`]['secured_forecast_value'] === 0 ? 0 : o_result[`610000_margin`]['secured_forecast_value']/o_result[`610000_sale`]['secured_forecast_value']
                    }
                }
            }
            
            // 객체를 배열로 변경
            let a_result = Object.values(o_result);
            let a_total = Object.values(o_total);
            let a_etc = Object.values(o_etc);

            /**
            * display_order, item_order기준 오름차순으로 정렬
            */
            let aSortFields = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" },
            ];
            a_result = sort_array(a_result, aSortFields)

            /**
            * 본부 레벨이 아닐 경우만 합계 데이터 push
            */
            if (org_col_nm !== 'hdqt_id') {
                oResult.push(...a_total)
            }
            /**
            * 본부 레벨이 아닐 경우만 기타 데이터 push
            */
            oResult.push(...a_result)
            if (curr_etc_pl.length > 0 || last_etc_pl.length>0) {
                oResult.push(...a_etc)
            }

            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
};