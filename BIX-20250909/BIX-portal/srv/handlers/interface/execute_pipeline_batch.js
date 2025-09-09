const cds = require('@sap/cds');
const call_sfdc_pipeline_batch = require('./function/call_sfdc_pipeline_batch');
const get_job_list = require('./function/get_job_list');
const get_job_schedule = require('./function/get_job_schedule');
const update_job_schedule = require('./function/update_job_schedule');

module.exports = (srv) => {
    srv.on('execute_pipeline_batch', async (req) => {
        // 주간 배치 Job 반환
        let aJob = await get_job_list();
        var oJob = aJob.find(oJob => oJob.action.includes("execute_pipeline_batch"));

        if (!oJob) return;

        // 10분 후에 실행되는 스케줄 반환 (description에 10m이 포함된 스케줄을 가져옴)
        let aSchedule = await get_job_schedule(oJob.jobId);
        let oSchedule = aSchedule.find(oSchedule => oSchedule.description.includes("10m"));
        if (!oSchedule) return;

        // 저장된 ver를 프로시저에 전달
        let oScheduleData = JSON.parse(oSchedule.data);
        if (oScheduleData.status === "P" && !!oScheduleData.ver) {  // status가 P(Pending)일 때는 ver을 넘김
            req.ver = oScheduleData.ver;
        }

        // 주간 배치 실행
        await call_sfdc_pipeline_batch(req).then(async (res) => {
            if (res.code === 'ok') {    // 성공
                // 스케줄 업데이트 (count : 0)
                var oUpdateSchedule = {
                    jobId: oSchedule.jobId,
                    scheduleId: oSchedule.scheduleId,
                    data: JSON.stringify({ count: 0, ver: res.ver_no, status: "S" }),
                    active: false,
                }
                update_job_schedule(oUpdateSchedule);

                // ai 스냅샷 로직
                try {
                    const reportService = await cds.connect.to('ReportService');

                    const sReportId = 'all_weekly_report'; 
                    const sType = 'W';     
                    const sOrgId = '5';             

                    // 주간 보고서 기준 날짜 계산
                    const now = new Date();
                    const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);

                    const y  = String(kst.getUTCFullYear());
                    const mN = kst.getUTCMonth() + 1;
                    const m  = String(mN).padStart(2, '0');

                    const firstDay   = new Date(Date.UTC(kst.getUTCFullYear(), mN - 1, 1));
                    const dow        = firstDay.getUTCDay();                     
                    const daysToMon  = (dow === 0) ? 1 : (dow === 1) ? 0 : (8 - dow);
                    const firstMon   = new Date(firstDay);
                    firstMon.setUTCDate(firstDay.getUTCDate() + daysToMon);

                    const thisMon = new Date(kst);
                    const thisDow = thisMon.getUTCDay();
                    thisMon.setUTCDate(thisMon.getUTCDate() - ((thisDow + 6) % 7));

                    const diffDays = Math.floor((thisMon - firstMon) / (24 * 60 * 60 * 1000));
                    const w = (diffDays < 0) ? 1 : Math.floor(diffDays / 7) + 1;

                    const sReportPeriod = `${y}-${m}-W${w}`;

                    const payload = {
                        type: sType,
                        report_id: sReportId,
                        report_period: sReportPeriod,
                        target_org_id: sOrgId,
                    };

                    console.log(`[execute_pipeline_batch] 스냅샷 시작: ${sReportId} (${sReportPeriod})`);

                    await reportService.create_snapshot(payload);
                    console.log(`[execute_pipeline_batch] 스냅샷 성공: ${sReportId} (${sReportPeriod})`);
                } catch (e) {
                    console.error('[execute_pipeline_batch] 스냅샷 실패:', e?.message || e);
                }

            } else {    // 실패
                let count = oScheduleData.count;
                if (count >= 3) {   // 3회 초과 실패 시
                    // 스케줄 업데이트 (count : 0)
                    var oUpdateSchedule = {
                        jobId: oSchedule.jobId,
                        scheduleId: oSchedule.scheduleId,
                        data: JSON.stringify({ count: 0, ver: res.ver_no, status: "E" }),
                        active: false,
                    }
                    update_job_schedule(oUpdateSchedule);

                    // Pending 데이터의 tag를 E로 변경
                    const tx_main = cds.tx(req);
                    const db = await cds.connect.to('db');
                    const common_version_sfdc = db.entities('common').version_sfdc;

                    // version_sfdc 테이블에서 해당 버전에 대한 tag를 E로 변경
                    await tx_main.run(UPDATE(common_version_sfdc).set({ tag: 'E' }).where({ ver_sfdc: res.ver_no }));   // P(Pending) -> E(Error)
                } else {    // 3회 이하 실패
                    // 스케줄 업데이트 (count : +1)
                    var oUpdateSchedule = {
                        jobId: oSchedule.jobId,
                        scheduleId: oSchedule.scheduleId,
                        data: JSON.stringify({ count: ++count, ver: res.ver_no, status: "P" }),  // 실패 시 ver 정보를 같이 보냄
                        active: true,
                    }
                    update_job_schedule(oUpdateSchedule);
                }
            }
        });
    })
}
