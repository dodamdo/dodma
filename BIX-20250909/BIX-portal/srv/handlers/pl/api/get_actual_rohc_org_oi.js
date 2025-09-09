const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_actual_rohc_org_oi', async (req) => {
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
             * pl.wideview_org_view [실적]
             * [부문/본부/팀 + 년,month_amt,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
             */
            const pl_view = db.entities('pl').wideview_org_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_org_view;
            /**
             * sga.wideview_view [sg&a 집계]
             * [부문/본부/팀 + 년,month_amt,금액] 프로젝트 판관비 집계 뷰
             */
            const sga_view = db.entities('sga').wideview_view;
            /**
             * rsp.wideview_view [비용 집계]
             * [부문/본부/팀 + 년,month_amt,금액] 프로젝트 비용 집계 뷰
             */
            const rsp_view = db.entities('rsp').wideview_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {'year' : year, 'month' : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {'year' : year, 'month' : { '>=' : version_month}} };
            }

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) {return '조직 조회 실패';}
            if (orgInfo.lv3_ccorg_cd === '237100') {return [];} // cco 하위는 빈배열 반환

            // 조직 정보
            const org_col_nm = orgInfo.org_level+'_ccorg_cd';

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

            //검색에 사용할 column 구성
            const a_margin_column = [];
            const a_margin_total_column = [];
            const a_sga_column = [];
            const a_sga_total_column = [];
            const a_rsp_rohc_labor_amt_ym = [];
            const a_rsp_rohc_labor_amt_y_total = [];
            for(let i=1;i<=12; i++){
                if(i<=Number(month)){
                    a_margin_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
                    a_sga_column.push(`ifnull(sum(labor_m${i}_amt), 0)+ifnull(sum(exp_m${i}_amt), 0)+ifnull(sum(iv_m${i}_amt), 0)`)
                    a_rsp_rohc_labor_amt_ym.push(`ifnull(sum(rohc_labor_m${i}_amt), 0)`)
                };
                a_margin_total_column.push(`ifnull(sum(margin_m${i}_amt), 0)`)
                a_sga_total_column.push(`ifnull(sum(labor_m${i}_amt), 0)+ifnull(sum(exp_m${i}_amt), 0)+ifnull(sum(iv_m${i}_amt), 0)`)
                a_rsp_rohc_labor_amt_y_total.push(`ifnull(sum(rohc_labor_m${i}_amt), 0)`)
            };
            const s_margin_column = "("+a_margin_column.join(' + ')+') as margin_amount_sum';
            const s_margin_sum_total_col = "("+a_margin_total_column.join(' + ')+') as margin_total_amount_sum';
            const s_sga_column = "(" + a_sga_column.join(' + ') + ') as sga_amount_sum';
            const s_sga_total_column = "(" + a_sga_total_column.join(' + ') + ') as sga_total_amount_sum';
            const s_rsp_rohc_labor_amt_ym = "(" + a_rsp_rohc_labor_amt_ym.join(' + ') + ') as rsp_rohc_labor_ym_amt';
            const s_rsp_rohc_labor_amt_y_total = "(" + a_rsp_rohc_labor_amt_y_total.join(' + ') + ')  as rsp_rohc_labor_y_amt_sum';

            // pl 검색 조건
            const pl_col_list = ['year', 'lv3_ccorg_cd', s_margin_column, s_margin_sum_total_col];
            const pl_where_conditions = { 'lv3_ccorg_cd': {'!=':'610000'}, and:{...date_where}};
            const pl_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            /**
             * SG&A 조회용 컬럼
             * shared_exp_yn false = 사업 / true = 전사
             */
            const sga_col_list = ['year', 'lv3_ccorg_cd', s_sga_column, s_sga_total_column];
            const sga_where_conditions = { 'is_total_cc': { in: [false, null] }, 'lv3_ccorg_cd': {'!=':'610000'}, and:{...date_where} };
            const sga_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            // rsp 조회용 정보
            const rsp_col_list = ['year', 'lv3_ccorg_cd', s_rsp_rohc_labor_amt_ym, s_rsp_rohc_labor_amt_y_total];
            const rsp_where_conditions = { [org_col_nm]: orgInfo.org_ccorg_cd, is_delivery: true, 'lv3_ccorg_cd': {'!=':'610000'}, and:{...date_where} };
            const rsp_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            const pl_column = [...pl_col_list, `${search_org} as id`, `${search_org_name} as name`, `${search_org_ccorg} as ccorg`];
            const pl_where = org_col_nm.includes('lv1') ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: orgInfo.org_ccorg_cd };
            const pl_groupBy = [...pl_groupBy_cols, search_org, search_org_name, search_org_ccorg];

            const sga_column = [...sga_col_list, `${search_org} as id`, `${search_org_name} as name`, `${search_org_ccorg} as ccorg`];
            const sga_where = org_col_nm.includes('lv1') ? sga_where_conditions : { ...sga_where_conditions, [org_col_nm]: orgInfo.org_ccorg_cd };
            const sga_groupBy = [...sga_groupBy_cols, search_org, search_org_name, search_org_ccorg];

            const rsp_column = [...rsp_col_list, `${search_org} as id`, `${search_org_name} as name`, `${search_org_ccorg} as ccorg`];
            const rsp_where = rsp_where_conditions;
            const rsp_groupBy = [...rsp_groupBy_cols, search_org, search_org_name, search_org_ccorg];

            // DB 쿼리 실행 (병렬)
            const [target_query, pl_data, account_pl_data, sga_data, rsp_data, org_query] = await Promise.all([
                get_org_target(req,year, ['A04','A06','C04'],'org'),
                SELECT.from(pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(account_pl_view).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(rsp_view).columns(rsp_column).where(rsp_where).groupBy(...rsp_groupBy),
                SELECT.from(org_full_level).where({ 'org_tag' : req.data?.tag })
            ]);

            // 데이터 없으면 빈배열 반환
            if((!pl_data.length && !sga_data.length && !account_pl_data.length || orgInfo.lv3_ccorg_cd === '610000')){
                return [];
            }

            //org 정리 및 ackerton 리스트 작성
            const org_query_data = [];
            org_query.forEach(data=>{
                if(data[org_col_nm] === orgInfo.org_ccorg_cd && data['org_level'] !== 'team' && data['org_level'] === child_level && data.org_tp === 'delivery'){
                    org_query_data.push(data);
                }
            });

            const org_list = [];
            org_query_data.forEach(data => {
                if (!org_list.find(data2 => data2.id === data[search_org]) && data[search_org] && data.lv3_ccorg_cd !== '610000') {
                    let oTemp = {
                        id: data[search_org],
                        name: data[search_org_name],
                        ccorg: data[search_org_ccorg],
                        org_order: data['org_order'],
                        org_tp: data['org_tp']
                    };
                    org_list.push(oTemp);
                };
            });

            //데이터 정리
            const o_data = {};
            if(pl_data?.length > 0 && orgInfo.lv3_ccorg_cd !== '237100'){
                pl_data.forEach(o_pl => {
                    if (!o_data[`${o_pl.id}`]) {
                        const o_curr_target = target_query.find(o_target => o_target.org_ccorg_cd === o_pl.ccorg)
                        o_data[`${o_pl.id}`] = { id: o_pl.id, name: o_pl.name, ccorg: o_pl.ccorg, curr_target: o_curr_target?.target_rohc ?? 0, curr_margin:0, last_margin:0, last_margin_sum:0, curr_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt_sum:0, curr_sga_amount_sum:0, last_sga_amount_sum:0, last_sga_total_amount_sum:0}
                    }
                    if (o_pl.year === year) {
                        o_data[`${o_pl.id}`]['curr_margin'] += (o_pl?.margin_amount_sum ?? 0)
                    } else if (o_pl.year === last_year) {
                        o_data[`${o_pl.id}`]['last_margin'] += (o_pl?.margin_amount_sum ?? 0)
                        o_data[`${o_pl.id}`]['last_margin_sum'] += (o_pl?.margin_total_amount_sum ?? 0)
                    }
                })
            }

            if(orgInfo.org_level !== 'lv1' && orgInfo.org_level !== 'lv2' && orgInfo.lv3_ccorg_cd === '237100'){
                if(account_pl_data?.length > 0){
                    account_pl_data.forEach(o_acc_pl => {
                        if (!o_data[`${o_acc_pl.id}`]) {
                            const o_curr_target = target_query.find(o_target => o_target.org_ccorg_cd === o_acc_pl.ccorg)
                            o_data[`${o_acc_pl.id}`] = { id: o_acc_pl.id, name: o_acc_pl.name, ccorg: o_acc_pl.ccorg, curr_target: o_curr_target?.target_rohc ?? 0, curr_margin:0, last_margin:0, last_margin_sum:0, curr_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt_sum:0, curr_sga_amount_sum:0, last_sga_amount_sum:0, last_sga_total_amount_sum:0}
                        }
                        if (o_acc_pl.year === year) {
                            o_data[`${o_acc_pl.id}`]['curr_margin'] += (o_acc_pl?.margin_amount_sum ?? 0)
                        } else if (o_acc_pl.year === last_year) {
                            o_data[`${o_acc_pl.id}`]['last_margin'] += (o_acc_pl?.margin_amount_sum ?? 0)
                            o_data[`${o_acc_pl.id}`]['last_margin_sum'] += (o_acc_pl?.margin_total_amount_sum ?? 0)
                        }
                    })
                }
            }

            if(rsp_data?.length > 0){
                rsp_data.forEach(o_rsp => {
                    if (!o_data[`${o_rsp.id}`]) {
                        const o_curr_target = target_query.find(o_target => o_target.org_ccorg_cd === o_rsp.ccorg)
                        o_data[`${o_rsp.id}`] = { id: o_rsp.id, name: o_rsp.name, ccorg: o_rsp.ccorg, curr_target: o_curr_target?.target_rohc ?? 0, curr_margin:0, last_margin:0, last_margin_sum:0, curr_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt_sum:0, curr_sga_amount_sum:0, last_sga_amount_sum:0, last_sga_total_amount_sum:0}
                    }
                    if (o_rsp.year === year) {
                        o_data[`${o_rsp.id}`]['curr_rsp_rohc_labor_amt'] += (o_rsp?.rsp_rohc_labor_ym_amt ?? 0)
                    } else if (o_rsp.year === last_year) {
                        o_data[`${o_rsp.id}`]['last_rsp_rohc_labor_amt'] += (o_rsp?.rsp_rohc_labor_ym_amt ?? 0)
                        o_data[`${o_rsp.id}`]['last_rsp_rohc_labor_amt_sum'] += (o_rsp?.rsp_rohc_labor_y_amt_sum ?? 0)
                    } 
                })
            }

            if(sga_data?.length > 0){
                sga_data.forEach(o_sga => {
                    if (!o_data[`${o_sga.id}`]) {
                        const o_curr_target = target_query.find(o_target => o_target.org_ccorg_cd === o_sga.ccorg)
                        o_data[`${o_sga.id}`] = { id: o_sga.id, name: o_sga.name, ccorg: o_sga.ccorg, curr_target: o_curr_target?.target_rohc ?? 0, curr_margin:0, last_margin:0, last_margin_sum:0, curr_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt:0, last_rsp_rohc_labor_amt_sum:0, curr_sga_amount_sum:0, last_sga_amount_sum:0, last_sga_total_amount_sum:0}
                    }
                    if (o_sga.year === year) {
                        o_data[`${o_sga.id}`]['curr_sga_amount_sum'] += (o_sga?.sga_amount_sum ?? 0)
                    } else if (o_sga.year === last_year) {
                        o_data[`${o_sga.id}`]['last_sga_amount_sum'] += (o_sga?.sga_amount_sum ?? 0)
                        o_data[`${o_sga.id}`]['last_sga_total_amount_sum'] += (o_sga?.sga_total_amount_sum ?? 0)
                    }
                })
            }
            const a_data = Object.values(o_data);

            // 합계 베이스 데이터
            let total_name = '합계';
            if(orgInfo.org_level === 'hdqt' || orgInfo.org_level === 'team' || orgInfo.org_ccorg_cd === '237100'){
                total_name = orgInfo.org_name;
            };
            const o_total = { "display_order": 0, "org_id": org_id, "org_name": total_name };

            //최종 데이터 정리
            const org_data = [];
            org_list.forEach((data) => {
                const o_rohc_data = a_data.find(o_data => o_data.id === data.id);
                if (o_rohc_data) {
                    org_data.push({
                        "display_order": data.org_order,
                        "org_id": data.id,
                        "org_name": data.name,
                        "target_curr_y_value": o_rohc_data?.curr_target ?? 0,
                        "actual_curr_ym_value": (o_rohc_data?.curr_rsp_rohc_labor_amt ?? 0) === 0 ? 0 : ((o_rohc_data?.curr_margin ?? 0) - (o_rohc_data?.curr_sga_amount_sum ?? 0)) / o_rohc_data.curr_rsp_rohc_labor_amt,
                        "actual_last_ym_value": (o_rohc_data?.last_rsp_rohc_labor_amt ?? 0) === 0 ? 0 : ((o_rohc_data?.last_margin ?? 0) - (o_rohc_data?.last_sga_amount_sum ?? 0)) / o_rohc_data.last_rsp_rohc_labor_amt,
                        "actual_curr_ym_value_gap": ((o_rohc_data?.curr_rsp_rohc_labor_amt ?? 0) === 0 ? 0 : ((o_rohc_data?.curr_margin ?? 0) - (o_rohc_data?.curr_sga_amount_sum ?? 0)) / o_rohc_data.curr_rsp_rohc_labor_amt) - ((o_rohc_data?.last_rsp_rohc_labor_amt ?? 0) === 0 ? 0 : ((o_rohc_data?.last_margin ?? 0) - (o_rohc_data?.last_sga_amount_sum ?? 0)) / o_rohc_data.last_rsp_rohc_labor_amt),
                        "actual_curr_ym_profit": (o_rohc_data?.curr_margin ?? 0) - (o_rohc_data?.curr_sga_amount_sum ?? 0),
                        "actual_last_ym_profit": (o_rohc_data?.last_margin ?? 0) - (o_rohc_data?.last_sga_amount_sum ?? 0),
                        "actual_curr_ym_profit_gap": ((o_rohc_data?.curr_margin ?? 0) - (o_rohc_data?.curr_sga_amount_sum ?? 0)) - ((o_rohc_data?.last_margin ?? 0) - (o_rohc_data?.last_sga_amount_sum ?? 0)),
                        "actual_curr_ym_labor": o_rohc_data?.curr_rsp_rohc_labor_amt ?? 0,
                        "actual_last_ym_labor": o_rohc_data?.last_rsp_rohc_labor_amt ?? 0,
                        "actual_curr_ym_labor_gap": (o_rohc_data?.curr_rsp_rohc_labor_amt ?? 0) - (o_rohc_data?.last_rsp_rohc_labor_amt ?? 0)
                    });
                }
            });

            //합계 값을 위한 합산
            let actual_curr_total_margin = pl_data.reduce((iSum, oData) => {
                if (oData.year == year) {
                    iSum += parseInt(oData.margin_amount_sum)
                }
                return iSum;
            }, 0);

            let actual_last_total_margin = pl_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.margin_amount_sum)
                }
                return iSum;
            }, 0);

            let actual_last_total_margin_sum = pl_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.margin_total_amount_sum)
                }
                return iSum;
            }, 0);

            //cco 검색시 account_pl_data의 값으로 대체
            if(orgInfo.org_level !== 'lv1' && orgInfo.org_level !== 'lv2' && orgInfo.lv3_ccorg_cd === '237100'){
                actual_curr_total_margin = 0;
                actual_last_total_margin = 0;
                actual_last_total_margin_sum = 0;

                let actual_curr_acc_total_margin = account_pl_data.reduce((iSum, oData) => {
                    if (oData.year == year) {
                        iSum += parseInt(oData.margin_amount_sum)
                    }
                    return iSum;
                }, 0);
                actual_curr_total_margin += (actual_curr_acc_total_margin ?? 0);

                let actual_last_acc_total_margin = account_pl_data.reduce((iSum, oData) => {
                    if (oData.year == last_year) {
                        iSum += parseInt(oData.margin_amount_sum)
                    }
                    return iSum;
                }, 0);
                actual_last_total_margin += (actual_last_acc_total_margin ?? 0);

                let actual_last_acc_total_margin_sum = account_pl_data.reduce((iSum, oData) => {
                    if (oData.year == last_year) {
                        iSum += parseInt(oData.margin_total_amount_sum)
                    }
                    return iSum;
                }, 0);
                actual_last_total_margin_sum += (actual_last_acc_total_margin_sum ?? 0);
            };

            let actual_curr_total_sga = sga_data.reduce((iSum, oData) => {
                if (oData.year == year) {
                    iSum += parseInt(oData.sga_amount_sum)
                }
                return iSum;
            }, 0);

            let actual_last_total_sga = sga_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.sga_amount_sum)
                }
                return iSum;
            }, 0);

            let actual_last_total_sga_sum = sga_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.sga_total_amount_sum)
                }
                return iSum;
            }, 0);

            let actual_curr_total_rsp = rsp_data.reduce((iSum, oData) => {
                if (oData.year == year) {
                    iSum += parseInt(oData.rsp_rohc_labor_ym_amt)
                }
                return iSum;
            }, 0);

            let actual_last_total_rsp = rsp_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.rsp_rohc_labor_ym_amt)
                }
                return iSum;
            }, 0);

            let actual_last_total_rsp_sum = rsp_data.reduce((iSum, oData) => {
                if (oData.year == last_year) {
                    iSum += parseInt(oData.rsp_rohc_labor_y_amt_sum)
                }
                return iSum;
            }, 0);
            
            //합계 데이터 정리
            o_total['actual_curr_ym_value'] = (actual_curr_total_rsp ?? 0) === 0 ? 0 : ((actual_curr_total_margin ?? 0) - (actual_curr_total_sga ?? 0)) / actual_curr_total_rsp;
            o_total['actual_last_ym_value'] = (actual_last_total_rsp ?? 0) === 0 ? 0 : ((actual_last_total_margin ?? 0) - (actual_last_total_sga ?? 0)) / actual_last_total_rsp;
            const o_curr_target = target_query.find(o_target => o_target.org_id === org_id);

            o_total['target_curr_y_value'] = (o_curr_target?.target_rohc ?? 0);
            o_total['actual_curr_ym_rate'] = o_total['target_curr_y_value'] === 0 ? 0 : o_total['actual_curr_ym_value'] / o_total['target_curr_y_value'];
            o_total['actual_last_ym_rate'] = (actual_last_total_rsp_sum ?? 0) === 0 || (actual_last_total_rsp ?? 0) === 0 ? 0 : (((actual_last_total_margin ?? 0) - (actual_last_total_sga ?? 0)) / actual_last_total_rsp) / (((actual_last_total_margin_sum ?? 0) - (actual_last_total_sga_sum ?? 0)) / actual_last_total_rsp_sum);
            o_total['actual_curr_ym_value_gap'] = o_total['actual_curr_ym_value'] - o_total['actual_last_ym_value'];
            o_total['actual_curr_ym_rate_gap'] = o_total['actual_curr_ym_rate'] - o_total['actual_last_ym_rate'];

            const o_result_total = {
                "display_order": o_total['display_order'],
                "org_id": o_total['org_id'],
                "org_name": o_total['org_name'],
                "target_curr_y_value": o_total['target_curr_y_value'],
                "actual_curr_ym_value": o_total['actual_curr_ym_value'],
                "actual_last_ym_value": o_total['actual_last_ym_value'],
                "actual_curr_ym_value_gap": o_total['actual_curr_ym_value_gap'],
                "actual_curr_ym_profit": (actual_curr_total_margin ?? 0) - (actual_curr_total_sga ?? 0),
                "actual_last_ym_profit": (actual_last_total_margin ?? 0) - (actual_last_total_sga ?? 0),
                "actual_curr_ym_profit_gap": ((actual_curr_total_margin ?? 0) - (actual_curr_total_sga ?? 0)) - ((actual_last_total_margin ?? 0) - (actual_last_total_sga ?? 0)),
                "actual_curr_ym_labor": actual_curr_total_rsp ?? 0,
                "actual_last_ym_labor": actual_last_total_rsp ?? 0,
                "actual_curr_ym_labor_gap": (actual_curr_total_rsp ?? 0) - (actual_last_total_rsp ?? 0)
            }

            oResult.push(o_result_total);
            if(org_col_nm !== 'hdqt_id' && org_col_nm !== 'team_id'){
                oResult.push(...org_data);
            }

            //값이 모두0이면 빈배열 리턴
            const chk_zero = oResult.every(data=>!data.target_curr_y_value && !data.actual_curr_ym_value && !data.actual_last_ym_value );
            if(chk_zero){ return []; };

            // 정렬
            const aSortFields = [
                { field: "display_order", order: "asc" }
            ];
            oResult = sort_array(oResult, aSortFields);
            
            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}