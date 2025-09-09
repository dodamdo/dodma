const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const sort_array = require('../../function/sort_array');

module.exports = (srv) => {
    srv.on('get_actual_m_rohc_org_oi', async (req) => {
        try {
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
            if (orgInfo.lv3_ccorg_cd === '237100'){return [];} // cco 하위는 빈배열 반환
            
            // 조직 정보
            const org_col_nm = orgInfo.org_level + '_id';

            //검색에 사용할 column 구성
            const a_margin_column = [];
            const a_sga_column = [];
            const a_rsp_rohc_labor_amt_ym = [];
            for (let i = 1; i <= Number(month); i++) {
                a_margin_column.push(`sum(margin_m${i}_amt)`);
                a_sga_column.push(`sum(labor_m${i}_amt)+sum(exp_m${i}_amt)+sum(iv_m${i}_amt)`);
                a_rsp_rohc_labor_amt_ym.push(`sum(rohc_labor_m${i}_amt)`);
            };
            const s_margin_column = "(" + a_margin_column.join(' + ') + ') as margin_amount_sum';
            const s_sga_column = "(" + a_sga_column.join(' + ') + ') as amount_sum';
            const s_rsp_rohc_labor_amt_ym = "(" + a_rsp_rohc_labor_amt_ym.join(' + ') + ') as rohc_labor_year_amt';

            // QUERY 공통 파라미터 선언
            // pl 검색 조건
            const pl_col_list = ['year', 'lv3_ccorg_cd', s_margin_column];
            const pl_where_conditions = { 'lv3_ccorg_cd': { '!=': '610000' }, and:{...date_where} };
            const pl_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            /**
             * SG&A 조회용 컬럼
             * shared_exp_yn false = 사업 / true = 전사
             */
            const sga_col_list = ['year', 'lv3_ccorg_cd', s_sga_column];
            const sga_where_conditions = { 'is_total_cc': { in: [false, null] }, 'lv3_ccorg_cd': { '!=': '610000' }, and:{...date_where} };
            const sga_groupBy_cols = ['year', 'lv3_ccorg_cd'];

            // rsp 조회용 정보
            const rsp_col_list = ['year', 'lv3_ccorg_cd', s_rsp_rohc_labor_amt_ym];
            const rsp_groupBy_cols = ['year', 'lv3_ccorg_cd'];
            const rsp_where_conditions = { [org_col_nm]: org_id, is_delivery: true, 'lv3_ccorg_cd': { '!=': '610000' }, and:{...date_where} };

            //조직 정보
            const org_col_nm_name = orgInfo['org_name'];
            let search_org, search_org_name, search_org_ccorg;
            if (org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id' || org_col_nm === 'lv3_id') {
                search_org = 'div_id';
                search_org_name = 'div_name';
                search_org_ccorg = 'div_ccorg_cd';
            } else if (org_col_nm === 'div_id') {
                search_org = 'hdqt_id';
                search_org_name = 'hdqt_name';
                search_org_ccorg = 'hdqt_ccorg_cd';
            } else if (org_col_nm === 'hdqt_id' || org_col_nm === 'team_id') {
                search_org = 'team_id';
                search_org_name = 'team_name';
                search_org_ccorg = 'team_ccorg_cd';
            } else { return; }

            // 검색 조건
            const pl_column = [...pl_col_list, `${search_org} as id`, `${search_org_name} as name`];
            const pl_where = org_col_nm.includes('lv1') ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id, org_tp: {'!=': 'account'} };  // Biz 조직 제거
            const pl_groupBy = [...pl_groupBy_cols, search_org, search_org_name];

            const sga_column = [...sga_col_list, `${search_org} as id`, `${search_org_name} as name`];
            const sga_where = org_col_nm.includes('lv1') ? sga_where_conditions : { ...sga_where_conditions, [org_col_nm]: org_id };
            const sga_groupBy = [...sga_groupBy_cols, search_org, search_org_name];

            const rsp_column = [...rsp_col_list, `${search_org} as id`, `${search_org_name} as name`];
            const rsp_where = rsp_where_conditions;
            const rsp_groupBy = [...rsp_groupBy_cols, search_org, search_org_name];

            //전체 조직 데이터
            const org_query = await SELECT.from(org_full_level).where({ 'org_tag' : req.data?.tag });

            //ackerton 하위 조직 리스트
            const ackerton_list = [];
            if ((orgInfo.org_level === 'lv1' || orgInfo.org_level === 'lv2') && org_tp !== 'account') {
                org_query.forEach(data => {
                    if (!ackerton_list.find(data2 => data2 === data[search_org]) && data[search_org] && data['lv3_ccorg_cd'] === '610000') {
                        ackerton_list.push(data.org_id);
                    }
                });
            };

            //조직 리스트 및 account 조직 리스트
            const org_list = [];
            const account_list = [];
            if (org_col_nm === 'lv1_id') {
                org_query.forEach(data => {
                    if (data.org_tp === 'account') {
                        account_list.push(data.org_id);
                    };
                });
            };

            org_query.forEach(data => {
                if (!org_list.find(data2 => data2.id === data[search_org]) && data[search_org]) {
                    const oTemp = {
                        id: data[search_org],
                        name: data[search_org_name],
                        ccorg: data[search_org_ccorg],
                        org_order: data['org_order']
                    };

                    if (org_col_nm === 'lv1_id' || org_col_nm === 'lv2_id') {
                        if (!account_list.includes(oTemp.id) && !ackerton_list.includes(oTemp.id) && data.org_tp === 'delivery') {
                            org_list.push(oTemp);
                        }
                    } else {
                        org_list.push(oTemp);
                    };
                };
            });

            // 조건에 따라 pl_view 선택
            let pl_view_select;
            if ((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account' || org_tp === 'account') {
                pl_view_select = account_pl_view;
            } else {
                pl_view_select = pl_view;
            };

            // DB 쿼리 실행 (병렬)
            const [pl_data, sga_data, rsp_data] = await Promise.all([
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(sga_view).columns(sga_column).where(sga_where).groupBy(...sga_groupBy),
                SELECT.from(rsp_view).columns(rsp_column).where(rsp_where).groupBy(...rsp_groupBy)
            ]);
            //데이터가 비어있을 경우 빈배열 리턴
            if (!pl_data.length && !sga_data.length && !rsp_data.length) {
                return []
            }

            // 데이터 가공
            let o_data = {};
            pl_data.forEach(o_pl => {
                if (!o_data[o_pl.id]) {
                    o_data[o_pl.id] = { id: o_pl.id, name: o_pl.name, curr_margin:0, curr_total_year_amt:0, curr_amount_sum:0 };
                }
                if (o_pl.year === year) {
                    o_data[o_pl.id]['curr_margin'] += (o_pl?.margin_amount_sum ?? 0);
                }
            })
            rsp_data.forEach(o_rsp => {
                if (!o_data[o_rsp.id]) {
                    o_data[o_rsp.id] = { id: o_rsp.id, name: o_rsp.name, curr_margin:0, curr_total_year_amt:0, curr_amount_sum:0 };
                }
                if (o_rsp.year === year) {
                    o_data[o_rsp.id]['curr_total_year_amt'] += (o_rsp?.rohc_labor_year_amt ?? 0);
                }
            })
            sga_data.forEach(o_sga => {
                if (!o_data[o_sga.id]) {
                    o_data[o_sga.id] = { id: o_sga.id, name: o_sga.name, curr_margin:0, curr_total_year_amt:0, curr_amount_sum:0 };
                }
                if (o_sga.year === year) {
                    o_data[o_sga.id]['curr_amount_sum'] += (o_sga?.amount_sum ?? 0);
                }
            })

            // 합계 로직
            const a_data = Object.values(o_data);
            const o_total = { "display_order": 0, "org_id": org_id, "org_name": org_col_nm_name };
            const org_data = [];
            org_list.forEach((data) => {
                const o_rohc_data = a_data.find(o_data => o_data.id === data.id);
                if (o_rohc_data) {
                    org_data.push({
                        "display_order": data.org_order,
                        "org_id": data.id,
                        "org_name": data.name,
                        "rohc": (o_rohc_data?.curr_total_year_amt ?? 0) === 0 ? 0 : ((o_rohc_data?.curr_margin ?? 0) - (o_rohc_data?.curr_amount_sum ?? 0)) / o_rohc_data.curr_total_year_amt
                    });
                }
            });

            let actual_curr_total_margin = pl_data.reduce((iSum, oData) => {
                if (oData.year === year) {
                    iSum += parseInt(oData.margin_amount_sum);
                }
                return iSum;
            }, 0);

            let actual_curr_total_sga = sga_data.reduce((iSum, oData) => {
                if (oData.year === year) {
                    iSum += parseInt(oData.amount_sum);
                }
                return iSum;
            }, 0);

            let actual_curr_total_rsp = rsp_data.reduce((iSum, oData) => {
                if (oData.year === year) {
                    iSum += parseInt(oData.rohc_labor_year_amt);
                }
                return iSum;
            }, 0);

            o_total['actual_curr_ym_value'] = (actual_curr_total_rsp ?? 0) === 0 ? 0 : ((actual_curr_total_margin ?? 0) - (actual_curr_total_sga ?? 0)) / actual_curr_total_rsp;

            const o_result_total = {
                "display_order": o_total['display_order'],
                "org_id": o_total['org_id'],
                "org_name": o_total['org_name'],
                "rohc": o_total['actual_curr_ym_value']
            }

            //부문 검색시 합계로 부분 값을 보여줌
            if (org_col_nm === 'div_id') {
                oResult.push(o_result_total);
            }
            oResult.push(...org_data);

            // display_order 순으로 최종 정렬
            const aSortFields = [
                { field: "display_order", order: "asc" }
            ];
            oResult = sort_array(oResult, aSortFields);

            return oResult;
        } catch (error) {
            console.error(error);
            return { code: error.code, message: error.message, isError: true }
        }
    });
}