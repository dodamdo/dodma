const create_job_schedule = require('./function/create_job_schedule');

module.exports = (srv) => {
    srv.on('create_job_schedule', async (req) => {
        const { schedule } = req.data;

        // 스케쥴 생성
        let result = await create_job_schedule(schedule);

        if (result.status === "201") {    // 생성 성공
            return {
                status: result.status,
                message: result.message
            }
        } else {    // 생성 실패
            return {
                status: result.status,
                message: result.message
            }
        }
    });
}