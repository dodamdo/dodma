module.exports = (srv) => {
    srv.on('create_snapshot', async (req) => {

        const { type, report_id, report_period } = req.data;

        const db = await cds.connect.to('db');
        const component_list_view = db.entities('report').component_list_view;
        const report = db.entities('report').Execution;

        const pl_api = await cds.connect.to('PL_Service');
        const ai_api = await cds.connect.to('AIService');

        /** 
         *  [temp]
         * org_id <= report 종류에 따라서 전사/부문 id 구성하여 아래 로직 수행하도록 코드 추가필요
         * start_date / end_date <= report_period 파라미터 값에 따라서 시작,종료일 계산 로직 추가필요
         */

        const org_id = '5';
        const start_date = '2025-06-30';
        const end_date = '2025-07-04';

        /*****************************************************************/

        /**
         * 리포트 별 필수 파라미터값 정의 및 조회 로직 필요!!
         * 
         * W
         * org_id , start_date , end_date
         * 
         * M
         * org_id, ?
         * 
         */

        try {

            /**
             * report_execution 데이터 포맷
             */
            const execute_data = {
                report_id: report_id,
                report_period: report_period,
                target_org_id: org_id,
                type: type,
                status: null,
                param_data: null,
                start_time: new Date(),
                end_time: null,
                component_results: []
            };

            // report 에 해당하는 componenent 정보 조회
            const component_list = await SELECT.from(component_list_view).where({ report_id: report_id });

            await Promise.allSettled(component_list.map(async comp => {
                // report_component 에 api 정보가 있는 경우에 한하여 실행
                if (comp.api) {

                    /**
                     * Component_Result 데이터 포맷
                     * */ 
                    let component_data = { 
                        component_id : comp.component_id,
                        page_number : comp.page_number,
                        display_order : comp.display_order,
                        result_data : null
                        // execution_time :
                        // status
                        // error_message
                    };

                    let aApi = comp.api.split('/');
                    let srv_path = aApi[3];
                    let api_path = aApi[4].split('(')[0];
                    let aParams = aApi[4].split('(')[1].split(')')[0].split(',');
                    let srv, params = {};

                    // component 에서 호출하는 api 서비스객체 분기처리
                    if (srv_path === 'pl_api') {
                        srv = pl_api;
                    } else if (srv_path === 'ai-api') {
                        srv = ai_api;
                    } else {
                        throw new error('Component data error');
                    }

                    // api 호출에 사용되는 고정값 파라미터, 보고서별 가변 파라미터(조직,시작/종료일) 설정
                    for (const p of aParams) {
                        let sKey = p.split('=')[0];
                        if (!p.split('=')[1].includes('${}')) {
                            // 고정 파라미터 값의 경우 그대로 사용
                            params[sKey] = p.split('=')[1];
                        } else {
                            // 보고서 타입 별 파라미터의 경우
                            switch (sKey) {
                                case 'org_id':
                                    params[sKey] = org_id;
                                    break;
                                case 'start_date':
                                    params[sKey] = start_date;
                                    break;
                                case 'end_date':
                                    params[sKey] = end_date;
                                    break;
                                // 그 외 케이스 직접 추가
                                default:
                                    break;
                            };
                        }
                    }

                    /**
                     * API 호출 = 스냅샷 데이터 호출
                     */

                    // 파라미터 view 조회
                    if (aApi[aApi.length - 1] === 'Set') {

                        // start_date , end_date 외 다른 패턴 추가시 코드 추가개발 필요
                        if (Object.prototype.hasOwnProperty.call(params, 'end_date')) {
                            component_data.result_data = await db.run(`
                                SELECT * FROM ai_${api_path}( start_date => ?, end_date => ? )`, [start_date, end_date]);
                        } else {
                            component_data.result_data = await db.run(`
                                SELECT * FROM ai_${api_path}( start_date => ? )`, [start_date]);
                        }


                    // function 조회
                    } else {
                        component_data.result_data = await srv[api_path]({
                            ...params
                        })
                    };
                    
                    // 스냅샷 데이터 추가
                    execute_data.component_results.push(component_data);
                }
            }))
            
            /**
             * Deep Insert Execution + Component_Result 한번에 저장
             */
            await INSERT.into(report).entries(execute_data);

            return 'data saved';


        } catch (error) {
            console.error(error);
            req.reject(503, error?.message || 'data save failed');
        }
    })
}