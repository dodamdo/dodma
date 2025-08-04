const cdsQl = require("@sap/cds/lib/ql/cds-ql");

module.exports = (srv) => {
    srv.on('execute_expense_co_batch', async (req) => {

        const db = await cds.connect.to('db');
        const tx = cds.tx(req);

        const common_version = db.entities('common').version;

        try {

            const ver_no = await SELECT.one.columns('ver').from(common_version).where({ tag: 'C' });

            await tx.run(`CALL P_IF_SGA_EXPENSE_CO_ERP_TRSF( VER => '${ver_no}', O_RESULT => ? )`)
                .then(res => {
                    if (res.O_RESULT.find(o => o.RESULT_CODE === 'NG')) {
                        throw new Error(res.O_RESULT.find(o => o.RESULT_CODE === 'NG'));
                    }
                })
                .catch(err => {
                    throw new Error(err);
                });

            let oReturn = {
                code: "ok",
                message: "Interface Batch Success!"
            }

            return oReturn;
        } catch (e) {
            return { code: "error", message: e.message };
        }
    })
}
