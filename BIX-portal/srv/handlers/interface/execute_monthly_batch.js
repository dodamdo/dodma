const { func } = require('@sap/cds/lib/ql/cds-ql');
const insert_if_log = require('./function/insert_if_log');

module.exports = (srv) => {
    srv.on('execute_monthly_batch', async (req) => {
        try {
            await insert_if_log({
                ver: 'ver_no',
                uuid: func('SYSUUID')[0],
                if_step: 'step',
                source: 'source',
                procedure_name: 'procedure_name',
                table_name: 'table',
                success_yn: true,
                log: '',
                err_cd: ''
            });

            return 'ok'
        } catch (e) {

            return e.toString();
        }
    })
}