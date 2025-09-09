module.exports = (srv) => {
    srv.on('direct_execute_batch', async (req) => {

        const db = await cds.connect.to('db');
        const { ver, job_name } = req.data;

        const interface_srv = await cds.connect.to('InterfaceService');

        const oReturn = {
            code: "",
            message: ""
        }

        try {

            const call_batch = await interface_srv.execute_batch({ ver: ver, job_name: job_name });

            if (call_batch.code !== 'ok') {
                throw new Error(call_batch.message);
            }

            oReturn.code = "ok";
            oReturn.message = "Interface Batch Success!";

            return oReturn;

        } catch (e) {
            // 해당 버전 실행 Error 처리 & 현재 버전(TAG = 'C') 일 경우는 유지
            if (ver_no && ver_tag !== 'C') {
                await tx_main.run(UPDATE(common_version).set({ tag: 'E' }).where({ ver: ver_no }));
            }

            oReturn.code = "error";
            oReturn.message = e.message;

            return oReturn;
        }
    })
}