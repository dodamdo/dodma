const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');
const get_org_target = require('../../function/get_org_target');
const sort_array = require('../../function/sort_array');
const get_br = require('../../function/get_br');

module.exports = (srv) => {
    srv.on('get_actual_br_org_detail', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            await check_ver_by_date(req);
            await check_user_auth(req);
            /**
             * API 리턴값 담을 배열 선언
             */
            const result_data = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            const { year, month, org_id } = req.data;
            // =========================== 조회 대상 DB 테이블 ===========================
            // entities('<cds namespace 명>').<cds entity 명>
            // srv .cds 에 using from 구문에 엔티티가 속한 db .cds 파일이 최소 한 번이라도 걸려있어야 db.entities 로 엔티티 인식가능
            // (서비스에 등록할 필요는 없음)
            /**
             * common.org_full_level_view [조직정보]
             * 조직구조 테이블
             */
            const org_full_level = db.entities('common').org_full_level_view;

            // QUERY 공통 파라미터 선언
            //조직 정보 조회
            const orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd', 'org_name']).where({ 'org_id': org_id, 'org_tag' : req.data?.tag })
            if (!orgInfo) return '조직 조회 실패'; // 화면 조회 시 유효하지 않은 조직코드 입력시 예외처리 추가 필요 throw error

            //조직 정보
            const org_level = orgInfo.org_level + '_ccorg_cd';
            const org_name = orgInfo.org_name;

            // DB 쿼리 실행 (병렬)
            const [br_data, org_full_level_data, target_data] = await Promise.all([
                get_br(req, orgInfo, 'actual_detail'),
                SELECT.from(org_full_level).where({ 'org_tag' : req.data?.tag }),
                get_org_target(req,year, ['A05', 'A07'],'org')
            ]);

            //값이 없으면 빈배열 리턴
            if((br_data?.length ?? 0) === 0){ return []; }

            // 선택한 조직의 하위 조직들을 기반으로 반복문 실행
            if(br_data[0].br.length > 0){
                br_data[0].br.forEach(data => {
                    let s_ccorg;
                    if(!data.LV3_CCORG_CD && !data.CCORG_CD){
                        return;
                    }else if(!data.LV3_CCORG_CD){
                        s_ccorg = 'CCORG_CD';
                    }else{
                        s_ccorg = 'LV3_CCORG_CD';
                    }
                    
                    //org 정보
                    const org = org_full_level_data.find(data2=>data2.org_ccorg_cd === data[s_ccorg]);

                    // 올해 BR(MM), BR(Cost) 목표값
                    const target = target_data.find(oData => data[s_ccorg] === oData["org_ccorg_cd"]);
                    const target_br_mm = target?.target_br_mm ?? 0;
                    const target_br_cost = target?.target_br_cost ?? 0;

                    // BR(MM)
                    const oMM = {
                        type: "BR(MM)",
                        org_id: org.org_id,
                        org_name: org.org_name,
                        display_order: org.org_order,
                        item_order: 1,
                        target_curr_y_value: target_br_mm / 100,
                        actual_curr_ym_value: data?.MM_M_SECURED ?? 0, // 당월 실적 : (확보 + 미확보) / 총 MM
                        actual_last_ym_value: data?.MM_M_LAST_SECURED ?? 0, // 전년 동기 : (확보 + 미확보) / 총 MM
                        actual_curr_ym_value_gap: (data?.MM_M_SECURED ?? 0) - (data?.MM_M_LAST_SECURED ?? 0),
                        actual_curr_ym_rate: target_br_mm !== 0 ? ((data?.MM_M_SECURED ?? 0) / (target_br_mm / 100)) : 0, 
                        actual_last_ym_rate: (data?.MM_LAST_SECURED ?? 0) === 0 ? 0 : (data?.MM_M_LAST_SECURED ?? 0) / data.MM_LAST_SECURED, 
                        actual_curr_ym_rate_gap: (target_br_mm !== 0 ? ((data?.MM_M_SECURED ?? 0) / (target_br_mm / 100)) : 0) - ((data?.MM_LAST_SECURED ?? 0) === 0 ? 0 : (data?.MM_M_LAST_SECURED ?? 0) / data.MM_LAST_SECURED)
                    }

                    // BR(Cost)
                    const oCost = {
                        type: "BR(Cost)",
                        org_id: org.org_id,
                        org_name: org.org_name,
                        display_order: org.org_order,
                        item_order: 2,
                        target_curr_y_value: target_br_cost/100,
                        actual_curr_ym_value: data?.COST_M_SECURED ?? 0,
                        actual_last_ym_value: data?.COST_M_LAST_SECURED ?? 0,
                        actual_curr_ym_value_gap: (data?.COST_M_SECURED ?? 0) - (data?.COST_M_LAST_SECURED ?? 0),
                        actual_curr_ym_rate: target_br_cost !== 0 ? ((data?.COST_M_SECURED ?? 0) / (target_br_cost / 100)) : 0, 
                        actual_last_ym_rate: (data?.COST_LAST_SECURED ?? 0) === 0 ? 0 : (data?.COST_M_LAST_SECURED ?? 0) / data.COST_LAST_SECURED, 
                        actual_curr_ym_rate_gap: (target_br_cost !== 0 ? ((data?.COST_M_SECURED ?? 0) / (target_br_cost / 100)) : 0) - ((data?.COST_LAST_SECURED ?? 0) === 0 ? 0 : (data?.COST_M_LAST_SECURED ?? 0) / data.COST_LAST_SECURED)
                    }

                    if(data.LV3_CCORG_CD !== '237100'){
                        result_data.push(oMM);
                        result_data.push(oCost);
                    }
                });
            }

            //합계 구성 로직
            const curr_target = target_data.find(oData => orgInfo["org_ccorg_cd"] === oData["org_ccorg_cd"]);
            const curr_target_br_mm = curr_target?.target_br_mm ?? 0;
            const curr_target_br_cost = curr_target?.target_br_cost ?? 0;

            let total_name = '합계';
            if(orgInfo.org_level === 'hdqt' || orgInfo.org_level === 'team' || orgInfo.org_ccorg_cd === '237100'){
                total_name = org_name;
            };

            const o_total_mm = {
                type: "BR(MM)",
                org_id: org_id,
                org_name: total_name,
                display_order: '001',
                item_order: 1,
                target_curr_y_value: curr_target_br_mm/100,
                actual_curr_ym_value: br_data[0].total?.MM_M_SECURED ?? 0,
                actual_last_ym_value: br_data[0].total?.MM_M_LAST_SECURED ?? 0,
                actual_curr_ym_value_gap: (br_data[0].total?.MM_M_SECURED ?? 0) - (br_data[0].total?.MM_M_LAST_SECURED ?? 0),
                actual_curr_ym_rate: curr_target_br_mm !== 0 ? ((br_data[0].total?.MM_M_SECURED ?? 0) / (curr_target_br_mm / 100)) : 0,
                actual_last_ym_rate: (br_data[0].total?.MM_LAST_SECURED ?? 0) === 0 ? 0 : (br_data[0].total?.MM_M_LAST_SECURED ?? 0) / br_data[0].total.MM_LAST_SECURED, 
                actual_curr_ym_rate_gap: (curr_target_br_mm !== 0 ? ((br_data[0].total?.MM_M_SECURED ?? 0) / (curr_target_br_mm / 100)) : 0) - ((br_data[0].total?.MM_LAST_SECURED ?? 0) === 0 ? 0 : (br_data[0].total?.MM_M_LAST_SECURED ?? 0) / br_data[0].total.MM_LAST_SECURED)
            }

            const o_total_cost = {
                type: "BR(Cost)",
                org_id: org_id,
                org_name: total_name,
                display_order: '002',
                item_order: 2,
                target_curr_y_value: curr_target_br_cost/100,
                actual_curr_ym_value: br_data[0].total?.COST_M_SECURED ?? 0,
                actual_last_ym_value: br_data[0].total?.COST_M_LAST_SECURED ?? 0,
                actual_curr_ym_value_gap: (br_data[0].total?.COST_M_SECURED ?? 0) - (br_data[0].total?.COST_M_LAST_SECURED ?? 0),
                actual_curr_ym_rate: curr_target_br_cost !== 0 ? ((br_data[0].total?.COST_M_SECURED ?? 0) / (curr_target_br_cost / 100)) : 0,
                actual_last_ym_rate: (br_data[0].total?.COST_LAST_SECURED ?? 0) === 0 ? 0 : (br_data[0].total?.COST_M_LAST_SECURED ?? 0) / br_data[0].total.COST_LAST_SECURED, 
                actual_curr_ym_rate_gap: (curr_target_br_cost !== 0 ? ((br_data[0].total?.COST_M_SECURED ?? 0) / (curr_target_br_cost / 100)) : 0) - ((br_data[0].total?.COST_LAST_SECURED ?? 0) === 0 ? 0 : (br_data[0].total?.COST_M_LAST_SECURED ?? 0) / br_data[0].total.COST_LAST_SECURED)
            }

            //최종 return 값 구성
            let oResult = [];
            oResult.push(o_total_mm);
            oResult.push(o_total_cost);
            if (!org_level.includes("hdqt")) {
                oResult.push(...result_data);
            }

            // 정렬
            const a_sort_field = [
                { field: "display_order", order: "asc" },
                { field: "item_order", order: "asc" }
            ];

            oResult = sort_array(oResult, a_sort_field);

            return oResult;
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true}
        } 
    });
}