const get_job_schedule = require('./function/get_job_schedule');

module.exports = (srv) => {
    srv.on('get_job_schedule', async (req) => {
        let { jobId, jobName } = req.data;

        if (jobName) {
            const interface_srv = await cds.connect.to('InterfaceService');
            let job_list = await interface_srv.get_job_list();
            let job = job_list.find(job => job.name === jobName);
            if (!job) {
                throw new Error('존재하지 않는 Job입니다.');
            }

            jobId = job.jobId;
        }

        // schedule 목록 반환
        let result = await get_job_schedule(jobId);

        if (result.status) {    // 호출 실패
            console.log(result.message);
            return [];
        } else {    // 호출 성공
            return result;
        }
    });
}