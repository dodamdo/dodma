const { func } = require('@sap/cds/lib/ql/cds-ql');
const { executeHttpRequest } = require('@sap-cloud-sdk/http-client');
const insert_if_log = require('./function/insert_if_log');
const call_rcv_batch = require('./function/call_rcv_batch');
const call_trsf_batch = require('./function/call_trsf_batch');
const DELETE = require('@sap/cds/lib/ql/DELETE');

module.exports = (srv) => {
    srv.on('execute_batch_set', async (req) => {

        const db = await cds.connect.to('db');
        const { ver, source, erp_ver,  auto_yn, batch } = req.data;

        const interface_srv = await cds.connect.to('InterfaceService');

        const common_version = db.entities('common').version;
        const common_interface_log = db.entities('common').interface_log;
        const common_interface_manage_view = db.entities('common').interface_manage_view;

        /**
         * 메인 트랜젝션
         */
        const tx_main = cds.tx(req);

        const ver_info = await SELECT.one.from(common_version)
                    .where({ ver: ver })
                    .orderBy('createdAt desc');
        
        const year = ver_info.year;
        const month = ver_info.month;

        let oInfo = {
            ver_no: ver,
            ver_tag: '',
            erp_ver: erp_ver,
            year: year,
            month: month,
            cust_param: batch.cust_param
        };

        try {
            if (!auto_yn && ver) {
                // [step-1&2 버전 코드 처리]
                // 버전정보에서 연월 설정
                const ver_info = await SELECT.one.from(common_version)
                    .where({ ver: ver })
                    .orderBy('ver desc');
                if (ver_info) {
                    oInfo.ver_no = ver_info.ver;
                    oInfo.ver_tag = ver_info.tag;
                    _year = ver_info.year;
                    _month = ver_info.month;
                } else {
                    throw new Error('호출 파라미터의 version 정보가 존재하지 않습니다');
                }
            }

            /**
             * 인터페이스 마스터 정보 조회
             */
            let batch_conditon = { use_yn: true, period: 'monthly', 'detail.represent_yn': true };
            if (source) batch_conditon = { use_yn: true, period: 'monthly', 'detail.represent_yn': true, source: source };

            const if_info = await SELECT.distinct.from(common_interface_manage_view)
                .columns('batch_title', 'namespace', 'period',
                    'detail.source as source', 'detail.is_yn as is_yn', 'detail.api as api', 'detail.api_parameter as api_parameter',
                    'detail.if_step as if_step', 'detail.table_name as table_name', 'detail.procedure_name as procedure_name')
                .where(batch_conditon);


            // ver log current_yn false 처리
            // await tx_batch.run(UPDATE(common_interface_log).set({ current_yn: false }).where({ ver: oInfo.ver_no, if_step: ?, source: ?,table: ? }));



            /**
             * RCV
             */
            const tx_rcv = cds.tx();
            const rcv_info = if_info.find(o => o.if_step === 'RCV');

            // 기존 데이터 삭제 후 배치 실행
            await tx_rcv.run(DELETE.from(rcv_info.table_name).where({ ver: oInfo.ver_no }));
            await tx_rcv.run(
                UPDATE(common_interface_log).set({ current_yn: false })
                    .where({ ver: oInfo.ver_no, if_step: rcv_info.if_step, source: rcv_info.source, table_name: rcv_info.table_name })
            );

            tx_rcv.commit();

            // [step-4 RCV 실행]
            await call_rcv_batch(rcv_info, oInfo);

            /**
             * TRSF
             */
            const tx_trsf = cds.tx();
            const trsf_info = if_info.find(o => o.if_step === 'TRSF');

            // 기존 데이터 삭제 후 배치 실행
            await tx_trsf.run(DELETE.from(trsf_info.table_name).where({ ver: oInfo.ver_no }));
            await tx_trsf.run(
                UPDATE(common_interface_log).set({ current_yn: false })
                    .where({ ver: oInfo.ver_no, if_step: trsf_info.if_step, source: trsf_info.source, table_name: trsf_info.table_name })
            );
            // [step-5 TRSF 실행]
            await tx_trsf.run(`CALL ${trsf_info.procedure_name}( VER => '${oInfo.ver_no}', O_RESULT => ? )`)
                .then(res => {
                    if (res.O_RESULT.find(o => o.RESULT_CODE === 'NG')) {
                        throw new Error(JSON.stringify(res.O_RESULT.find(o => o.RESULT_CODE === 'NG')));
                    }
                })
                .catch(err => {
                    throw new Error(err);
                });

            tx_trsf.commit();

            let oReturn = {
                code: "ok",
                message: "Interface Batch Success!"
            }

            tx_main.commit();
            
            return oReturn;

        } catch (e) {
            // 해당 버전 실행 Error 처리
            // if (!auto_yn && oInfo.ver_no && oInfo.ver_tag !== 'C') {
            //     await tx_main.run(UPDATE(common_version).set({ tag: 'E' }).where({ ver: oInfo.ver_no }));
            // }

            tx_main.commit();

            return { code: "error", message: e.message };
        }
    })
}