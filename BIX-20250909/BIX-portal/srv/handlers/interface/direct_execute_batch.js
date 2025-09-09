module.exports = (srv) => {
    srv.on('direct_execute_batch', async (req) => {

        // 파라미터
        const { ver, job_name, procedure_name, due_date = 0 } = req.data;

        const tx_main = cds.tx(req);

        // 반환값(Return)
        const oReturn = {
            code: "",
            message: ""
        }

        let ver_info;

        // 서비스
        const db = await cds.connect.to('db');
        const common_version = db.entities('common').version;
        const interface_srv = await cds.connect.to('InterfaceService');

        // 코드 관리의 배치 실행 시간 반환
        const common_code_header = db.entities('common').code_header;
        const code_batch_header = await SELECT.one.from(common_code_header).where({ category: 'batch' });
        if (!code_batch_header) throw new Error('배치 코드가 존재하지 않습니다.');

        // 배치 실행 시작 시간(시, 분)에 대한 코드 반환
        const common_code_item = db.entities('common').code_item;
        const code_batch_item = await SELECT.from(common_code_item).where({ header_ID: code_batch_header.ID });
        if (!code_batch_item) throw new Error('배치 코드가 존재하지 않습니다.');

        // 코드 관리에 저장된 배치 실행 시간, 분 반환
        const execution_hour = code_batch_item.find(item => item.value === "execution_hour")?.name;
        const execution_minute = code_batch_item.find(item => item.value === "execution_minute")?.name;
        if (!execution_hour || !execution_minute) throw new Error('배치 코드가 존재하지 않습니다.');

        const now = new Date();

        try {
            // 실행하려는 Job 정보
            const common_interface_schedule = db.entities('common').interface_schedule;
            const schedule_info = await SELECT.one.from(common_interface_schedule).where({ job_name: job_name });
            if (!schedule_info) {
                throw new Error('존재하지 않는 Job입니다.');
            }

            // Job에 해당 버전의 Schedule이 있는지 확인 / description이 closing(마감)인 스케쥴
            const schedule_list = await interface_srv.get_job_schedule({ jobId: schedule_info.job_id });
            const oSchedule = schedule_list.find(oSchedule => oSchedule.description === "closing" && oSchedule.type === "one-time");

            // 파라미터 버전 유효성 검사
            ver_info = await SELECT.one.from(common_version).where({ ver: ver }).orderBy('ver desc');
            if (!ver_info) {
                throw new Error('존재하지 않는 버전입니다.');
            }

            /**
             * 현재 시각에서 due_date만큼 더한 날짜를 반환
             * @param {Number} dayToAdd 더할 날짜
             * @returns {String} UTC가 적용된 타임스탬프
             */
            const fnAddDays = function (dayToAdd) {
                const result = new Date(now);

                // day가 0일 때, now로 고정
                if (!dayToAdd) {
                    return "now";
                }

                let count = 0;
                while (count < dayToAdd) {
                    result.setDate(result.getDate() + 1);   // 하루 추가

                    const day = result.getDay();
                    if (day !== 6 && day !== 0) {   // 토요일 및 일요일 제외
                        count++;
                    }
                }

                // 시간은 코드 관리의 execution_hour, execution_minute으로 설정
                result.setHours(execution_hour - 9, execution_minute, 0, 0);  // hour는 UTC 기준

                return new Date(result).toISOString();
            }

            // Job_Scheduler 설정 변경
            let oUpdateSchedule = {
                jobId: oSchedule?.jobId,
                scheduleId: oSchedule.scheduleId,
                time: fnAddDays(due_date),
                active: true,
                data: JSON.stringify({
                    ver: ver_info.ver,
                    job_name: job_name,
                    procedure_name: procedure_name  // 특정 프로시저만 실행할 때
                })
            }
            let response = await interface_srv.update_job_schedule(oUpdateSchedule);
            if (response.status !== 200) throw new Error('타임스탬프 변경에 실패하였습니다.');

            // sfdc일 때 예외 로직
            if (job_name === "bix_sfdc") {
                // sfdc 배치 수동 실행 시, cron 스케쥴 비활성화 및 startTime 변경
                const oCronSchedule = schedule_list.find(oSchedule => oSchedule.description === "closing" && oSchedule.type === "recurring");
                let oUpdateSchedule = {
                    jobId: oCronSchedule?.jobId,
                    scheduleId: oCronSchedule.scheduleId,
                    startTime: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString(),  // 다음달 1일부터 시작(이번 달은 생략)
                }
                let response = await interface_srv.update_job_schedule(oUpdateSchedule);
                if (response.status !== 200) throw new Error('SFDC 배치 비활성화에 실패하였습니다.');
            }

            // // execute_batch 실행
            // const call_batch = await interface_srv.execute_batch({ ver: ver_info.ver, job_name: job_name, procedure_name: procedure_name });
            // if (call_batch.code !== 'ok') {
            //     throw new Error(call_batch.message);
            // }

            oReturn.code = "ok";
            oReturn.message = "Interface Batch Success!";

            return oReturn;
        } catch (oEvent) {
            // 해당 버전 실행 Error 처리 & 현재 버전(TAG = 'C') 일 경우는 유지
            if (ver_info && ver_info.tag !== "C") {
                await tx_main.run(UPDATE(common_version).set({ tag: 'E' }).where({ ver: ver_info.ver }));
            }

            oReturn.code = "error";
            oReturn.message = oEvent.message;

            return oReturn;
        }
    })
}