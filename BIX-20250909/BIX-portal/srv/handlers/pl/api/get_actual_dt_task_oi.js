const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');

module.exports = (srv) => {
    srv.on('get_actual_dt_task_oi', async (req) => {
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
            const pl_view = db.entities('pl').wideview_dt_view;
            //org_tp:account, hybrid일 경우 사용
            const account_pl_view = db.entities('pl').wideview_account_dt_view;

            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            /**
             * common.dt_task [과제정보]
             * 조직구조 테이블
             */
            const dt_task = db.entities('common').dt_task_view
            // =================================================================================

            // function 입력 파라미터
            const { year, month, org_id, version_month } = req.data;
            const last_year = (Number(year) - 1).toString();
            let date_where = { 'year': last_year, or : {year : year, month : version_month} };
            if(month === '12'){
                date_where = { 'year': last_year, or : {year : year, month : { '>=' : version_month }} };
            }

            // QUERY 공통 파라미터 선언
            //검색용 컬럼 구성
            const a_sale_column = [];
            for (let i = 1; i <= Number(month); i++) {
                a_sale_column.push(`sum(sale_m${i}_amt)`)
            }
            const s_sale_column = "(" + a_sale_column.join(' + ') + ') as sale_amount_sum';

            //pl 검색용 조건 
            const pl_col_list = ['year', 'dgtr_task_cd', s_sale_column];
            const pl_where_conditions = { 'src_type': { 'not in': ['WA', 'D'] }, and:{...date_where} };
            const pl_groupBy_cols = ['year', 'dgtr_task_cd'];

            /**
             * org_id 파라미터값으로 조직정보 조회
             */
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_tp', 'lv3_ccorg_cd']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag });
            if (!orgInfo) return '조직 조회 실패';

            //조직 정보
            const org_col_nm = orgInfo.org_level+'_id';

            // 전사 (lv1_) 레벨 조회일 경우, 조직 정보가 없는 ccorg_cd 포함하도록, org_id 조건 없이 전체 aggregation
            const pl_column = pl_col_list;
            const pl_where = org_col_nm === 'lv1_id' ? pl_where_conditions : { ...pl_where_conditions, [org_col_nm]: org_id };
            const pl_groupBy = pl_groupBy_cols;

            // 검색할 pl_view 선택
            let pl_view_select;
            if((org_col_nm !== 'lv1_id' || org_col_nm !== 'lv2_id') && orgInfo.lv3_ccorg_cd === '237100' || orgInfo.org_tp === 'account'){
                pl_view_select = account_pl_view;
            }else{
                pl_view_select = pl_view;
            }

            // DB 쿼리 실행 (병렬)
            const [target_data, pl_data, dt_task_data] = await Promise.all([
                get_org_target(req,year, ['A01'],'dt'),
                SELECT.from(pl_view_select).columns(pl_column).where(pl_where).groupBy(...pl_groupBy),
                SELECT.from(dt_task).columns(['dgtr_task_cd', 'dgtr_task_nm', 'sort_order']).where({'tag' : req.data?.tag}).orderBy('sort_order')
            ]);

            //빈 데이터일 경우 빈배열 반환
            if(!pl_data.length){ return []; }

            //pl_data 1차 가공
            let o_data = {};
            pl_data.forEach(o_pl => {
                let o_find_dt = dt_task_data.find(data => data.dgtr_task_cd === o_pl.dgtr_task_cd);
                if (o_find_dt) {
                    if (!o_data[`${o_pl.dgtr_task_cd}`]) {
                        o_data[`${o_pl.dgtr_task_cd}`] = { id: o_pl.dgtr_task_cd };
                    }
                    if (o_pl.year === year) {
                        o_data[`${o_pl.dgtr_task_cd}`][`${year}`] = o_pl.sale_amount_sum;
                    } else if (o_pl.year === last_year) {
                        o_data[`${o_pl.dgtr_task_cd}`][`${last_year}`] = o_pl.sale_amount_sum;
                    }
                }
            })
            let a_result = Object.values(o_data);

            //합계 데이터를 위한 베이스 구성
            let o_total = { "display_order": 0, "id": 'total', "name": '합계' };

            dt_task_data.forEach(a => {
                const o_result_data = a_result.find(b => a.dgtr_task_cd === b.id);
                const i_target = target_data.find(oData => oData.dgtr_task_cd === a.dgtr_task_cd)?.target_sale || 0;
                const o_temp = {
                    "display_order": a.sort_order,
                    "id": a.dgtr_task_cd,
                    "name": a.dgtr_task_nm,
                    "target_curr_y_value": i_target,
                    "actual_curr_ym_value": o_result_data?.[`${year}`] ?? 0,
                    "actual_curr_ym_rate": (i_target) === 0 ? 0 : (o_result_data?.[`${year}`] ?? 0) / (i_target * 100000000)
                };
                oResult.push(o_temp);
            })

            //정렬
            oResult.sort((a, b) => a.display_order - b.display_order);
            a_result.forEach(data => {
                o_total['actual_curr_ym_value'] = (o_total['actual_curr_ym_value'] || 0) + (data?.[`${year}`] ?? 0);
            });

            //합계값 최종 구성 및 반환 배열의 최상위에 합계 값 넣기
            o_total['target_curr_y_value'] = target_data.reduce((iSum, oData) => iSum += oData.target_sale, 0).toFixed(2) || 0;
            o_total['actual_curr_ym_rate'] = (o_total?.['target_curr_y_value'] ?? 0) === 0 ? 0 : (o_total?.['actual_curr_ym_value'] ?? 0) / ((o_total?.['target_curr_y_value'] ?? 0) * 100000000);
            oResult.unshift(o_total);

            //값이 모두0이면 빈배열 리턴
            const chk_zero = oResult.every(data=>!data.target_curr_y_value && !data.actual_curr_ym_value );
            if(chk_zero){ return []; }

            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    });
}