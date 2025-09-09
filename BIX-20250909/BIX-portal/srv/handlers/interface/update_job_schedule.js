const update_job_schedule = require('./function/update_job_schedule');

module.exports = (srv) => {
    srv.on('update_job_schedule', async (req) => {
        const { schedule } = req.data;

        // 스케쥴 생성
        let result = await update_job_schedule(schedule);

        if (result.status === "200") {    // 수정 성공
            return {
                status: result.status,
                message: result.message
            }
        } else {    // 수정 실패
            return {
                status: result.status,
                message: result.message
            }
        }
    });
}