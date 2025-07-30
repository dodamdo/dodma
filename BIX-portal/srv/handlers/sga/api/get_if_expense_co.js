const check_user_auth = require('../../function/check_user_auth');

module.exports = (srv) => {
    srv.on('get_if_expense_co', async (req) => {
        try{
            /**
             * 핸들러 초기에 권한체크
             */
            // await check_user_auth(req);

            /**
             * API 리턴값 담을 배열 선언
             */
            const oResult = [];

            // cds 모듈을 통한 DB 커넥트
            const db = await cds.connect.to('db');

            // =========================== 조회 대상 DB 테이블 ===========================
            const code_header = db.entities('common').code_header;
            const if_expense_co = db.entities('sga').if_expense_co
            // =================================================================================

            const { year, month, org_id } = req.data;
            const last_year = (Number(year) - 1).toString();
            const next_year = (Number(year) + 1).toString();
            const i_month = Number(month);
            const a_month = []
            const i_index = month === '12' ? 12 : i_month+1
            for(let i = 1; i<=i_index; i++){
                a_month.push(i.toString().padStart(2,'0'))
            }
            
            const [gl_account_data] = await Promise.all([
                SELECT.from(code_header).where({ category:'exp_co_gl_account'}).columns(header => { header.items(item => { item.name }) }),
            ])
            
            let a_gl_account = gl_account_data[0].items.map(gl => gl.name)
            
            let sga_col_list = [
                'flag',
                'seq',
                'year',
                'month',
                'ccorg_cd',
                'gl_account',
                'commitment_item',
                'co_m1_amt',
                'co_m2_amt',
                'co_m3_amt',
                'co_m4_amt',
                'co_m5_amt',
                'co_m6_amt',
                'co_m7_amt',
                'co_m8_amt',
                'co_m9_amt',
                'co_m10_amt',
                'co_m11_amt',
                'co_m12_amt'
            ]

            let sga_where_conditions = {gl_account:{in:a_gl_account},year:year,month:{in:a_month}}
            let last_sga_where_conditions = {gl_account:{in:a_gl_account},year:last_year,month:'13'}
            let next_sga_where_conditions = {gl_account:{in:a_gl_account},year:next_year,month:'12'}
            
            const [sga_data,last_sga_data,next_sga_data] = await Promise.all([
                SELECT.from(if_expense_co).where(sga_where_conditions).columns(sga_col_list),
                SELECT.from(if_expense_co).where(last_sga_where_conditions).columns(sga_col_list),
                SELECT.from(if_expense_co).where(next_sga_where_conditions).columns(sga_col_list)
            ])
            oResult.push({name:`${last_year}년 12월`, count:last_sga_data.length, value:last_sga_data})
            a_month.forEach(m => {
                let a_sga = sga_data.filter(sga => sga.month === m)
                oResult.push({name:`${year}년 ${Number(m)}월`, count:a_sga.length, value:a_sga})
            })
            if(month === '12'){
                oResult.push({name:`${next_year}년 1월`, count:next_sga_data.length, value:next_sga_data})
            }

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}