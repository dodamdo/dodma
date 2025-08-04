const check_user_auth = require('../../function/check_user_auth');

module.exports = (srv) => {
    srv.on('get_if_wg', async (req) => {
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
            const if_wg = db.entities('pl').if_wg
            // =================================================================================

            const { year, month } = req.data;
            const last_year = (Number(year) - 1).toString();
            const next_year = (Number(year) + 1).toString();
            const i_month = Number(month);
            const a_month = []
            const i_index = month === '12' ? 12 : i_month+1
            for(let i = 1; i<=i_index; i++){
                a_month.push(i.toString().padStart(2,'0'))
            }
            
            let wg_col_list = [
                'flag',
                'year',
                'month',
                'prj_no',
                'rodr_ccorg_cd',
                'sale_ccorg_cd',
                'sale_m1_amt',
                'sale_m2_amt',
                'sale_m3_amt',
                'sale_m4_amt',
                'sale_m5_amt',
                'sale_m6_amt',
                'sale_m7_amt',
                'sale_m8_amt',
                'sale_m9_amt',
                'sale_m10_amt',
                'sale_m11_amt',
                'sale_m12_amt',
                'prj_prfm_m1_amt',
                'prj_prfm_m2_amt',
                'prj_prfm_m3_amt',
                'prj_prfm_m4_amt',
                'prj_prfm_m5_amt',
                'prj_prfm_m6_amt',
                'prj_prfm_m7_amt',
                'prj_prfm_m8_amt',
                'prj_prfm_m9_amt',
                'prj_prfm_m10_amt',
                'prj_prfm_m11_amt',
                'prj_prfm_m12_amt',
                'margin_m1_amt',
                'margin_m2_amt',
                'margin_m3_amt',
                'margin_m4_amt',
                'margin_m5_amt',
                'margin_m6_amt',
                'margin_m7_amt',
                'margin_m8_amt',
                'margin_m9_amt',
                'margin_m10_amt',
                'margin_m11_amt',
                'margin_m12_amt',
            ]

            let wg_where_conditions = {year:year,month:{in:a_month}}
            let last_wg_where_conditions = {year:last_year,month:'13'}
            let next_wg_where_conditions = {year:next_year,month:'12'}
            
            const [wg_data,last_wg_data,next_wg_data] = await Promise.all([
                SELECT.from(if_wg).where(wg_where_conditions).columns(wg_col_list),
                SELECT.from(if_wg).where(last_wg_where_conditions).columns(wg_col_list),
                SELECT.from(if_wg).where(next_wg_where_conditions).columns(wg_col_list)
            ])
            oResult.push({name:`${last_year}년 12월`, count:last_wg_data.length, value:last_wg_data})
            a_month.forEach(m => {
                let a_wg = wg_data.filter(wg => wg.month === m)
                oResult.push({name:`${year}년 ${Number(m)}월`, count:a_wg.length, value:a_wg})
            })
            if(month === '12'){
                oResult.push({name:`${next_year}년 1월`, count:next_wg_data.length, value:next_wg_data})
            }

            return oResult
        } catch(error) { 
            console.error(error); 
            return {code:error.code, message:error.message, isError: true} 
        } 
    })
}