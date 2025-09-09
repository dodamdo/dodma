/**
 * BR(MM), BR(COST)데이터 function 화
 * @param {String} year 검색연도
 * @param {String} month 검색월
 * @param {Object} orgInfo 조직데이터
 * @param {String} s_type 조직정보가 사용되는 유형 (인건비현황/인력추정 - sys, 인건비현황/추정치 - sys_detail, 실적PL 디테일 - actual_detail, 추정PL 디테일 - forecast_detail, 실적PL - actual, 추정PL 마스터테이블 - forecast)
 * @returns {Array}
 */
module.exports = async function (req, orgInfo,s_type) {
    // 결과값
    const aResult = []
    // cds 모듈을 통한 DB 커넥트
    const db = await cds.connect.to('db');

    // function 입력 파라미터
    const { year, month } = req.data;
    const s_version_month = req.data.version_month

    // 조직 데이터
    let org_level = orgInfo.org_level
    let org_col_nm = org_level + "_ccorg_cd"
    let org_ccorg_cd = orgInfo.org_ccorg_cd

    const last_year = (Number(year) - 1).toString();

    /**
     * bun_tp가 B/U/N 인 총 MM, bun_tp가 B인 총 MM, 사업기회 총 인건비
     * 조건 - delivery구분자, 조직정보
     */
    let s_column = `rsp.year`
    let s_where = `rsp.is_delivery = true and rsp.${org_col_nm} = '${org_ccorg_cd}'`
    let s_group_by = `year`

    // s_type 파라미터에 따른 column, order by에 조직정보 추가
    if(s_type.includes('sys')){
        s_column += ', org_order, ccorg_cd, div_id, hdqt_id, team_id, div_name, hdqt_name, team_name'
        s_group_by += ', org_order, ccorg_cd, div_id, hdqt_id, team_id, div_name, hdqt_name, team_name'
    }else {
        let s_child_level = ['div','hdqt'].includes(org_level) ? 'hdqt' : 'div'
        s_column += `, ${s_child_level}_ccorg_cd as ccorg_cd, ${s_child_level}_name as name, lv3_ccorg_cd`
        s_group_by += `, ${s_child_level}_ccorg_cd, ${s_child_level}_name, lv3_ccorg_cd`
    }

    // s_type 파라미터에 따른 필요한 데이터 추가
    if(['actual','forecast'].includes(s_type)){
        let s_rohc_lbor = ``
        for(let i=1; i<=12; i++){
            s_rohc_lbor += i === 12 ? `rsp.rohc_labor_m${i}_amt` : `rsp.rohc_labor_m${i}_amt + `
        }
        s_column += `,
        to_double(ifnull(sum(${s_rohc_lbor}),0)) as rohc_labor`
    }

    if(s_type === 'sys_detail'){
        // 월 mm 확보, 미확보 데이터 추가
        for(let i = 1; i<13; i++){
            s_column += `, 
            to_double(ifnull(sum(rsp.bun_mm_m${i}_amt),0)) as bun_mm_m${i}_amt,
            to_double(ifnull(sum(rsp.b_unsecured_mm_m${i}_amt),0)) as b_unsecured_mm_m${i}_amt,
            to_double(ifnull(sum(rsp.b_secured_mm_m${i}_amt),0)) as b_secured_mm_m${i}_amt`
        }
    }else if(s_type.includes('actual')){
        let s_bill_year_amt = ``
        let s_indirect_cost_year = ``
        let s_total_year_amt = ``
        let s_bun_mm_amt_sum = ``
        let s_b_secured_mm_amt_sum = ``
        let s_b_unsecured_mm_amt_sum = ``
        let s_rohc_lbor = ``
    
        for(let i=1; i<=Number(month); i++){
            // 누계 데이터를 위한 월 데이터 합
            s_bill_year_amt += i === Number(month) ? `rsp.bill_m${i}_amt` : `rsp.bill_m${i}_amt + `
            s_indirect_cost_year += i === Number(month) ? `rsp.indirect_cost_m${i}` : `rsp.indirect_cost_m${i} + `
            s_total_year_amt +=  i === Number(month) ? `rsp.total_m${i}_amt` : `rsp.total_m${i}_amt + `
            s_bun_mm_amt_sum +=  i === Number(month) ? `rsp.bun_mm_m${i}_amt` : `rsp.bun_mm_m${i}_amt + `
            s_b_secured_mm_amt_sum +=  i === Number(month) ? `rsp.b_secured_mm_m${i}_amt` : `rsp.b_secured_mm_m${i}_amt + `
            s_b_unsecured_mm_amt_sum +=  i === Number(month) ? `rsp.b_unsecured_mm_m${i}_amt` : `rsp.b_unsecured_mm_m${i}_amt + `
            s_rohc_lbor += i === Number(month) ? `rsp.rohc_labor_m${i}_amt` : `rsp.rohc_labor_m${i}_amt + `
        }
    
        // month까지의 누계 mm, cost (실적 PL에 사용)
        s_column += `,
        to_double(ifnull(sum(${s_bill_year_amt}),0)) as m_bill_year_amt,
        to_double(ifnull(sum(${s_indirect_cost_year}),0)) as m_indirect_cost_year,
        to_double(ifnull(sum(${s_total_year_amt}),0)) as m_total_year_amt,
        to_double(ifnull(sum(${s_bun_mm_amt_sum}),0)) as m_bun_mm_amt_sum,
        to_double(ifnull(sum(${s_b_secured_mm_amt_sum}),0)) as m_b_secured_mm_amt_sum,
        to_double(ifnull(sum(${s_b_unsecured_mm_amt_sum}),0)) as m_b_unsecured_mm_amt_sum,
        to_double(ifnull(sum(${s_rohc_lbor}),0)) as m_rohc_labor,
        to_double(ifnull(sum(rsp.bun_mm_amt_sum),0)) as bun_mm_amt_sum,
        to_double(ifnull(sum(rsp.b_secured_mm_amt_sum),0)) as b_secured_mm_amt_sum,
        to_double(ifnull(sum(rsp.b_unsecured_mm_amt_sum),0)) as b_unsecured_mm_amt_sum,
        to_double(ifnull(sum(rsp.total_year_amt),0)) as total_year_amt,
        to_double(ifnull(sum(rsp.bill_year_amt),0)) as bill_year_amt,
        to_double(ifnull(sum(rsp.indirect_cost_year),0)) as indirect_cost_year`
    }else{
        // 연간 데이터 추가
        s_column += `,
        to_double(ifnull(sum(rsp.bun_mm_amt_sum),0)) as bun_mm_amt_sum,
        to_double(ifnull(sum(rsp.b_secured_mm_amt_sum),0)) as b_secured_mm_amt_sum,
        to_double(ifnull(sum(rsp.b_unsecured_mm_amt_sum),0)) as b_unsecured_mm_amt_sum,
        to_double(ifnull(sum(rsp.total_year_amt),0)) as total_year_amt,
        to_double(ifnull(sum(rsp.bill_year_amt),0)) as bill_year_amt,
        to_double(ifnull(sum(rsp.indirect_cost_year),0)) as indirect_cost_year
        `
    }
    
    // month에 따라서 year, month조건 변경
    if(month === '12'){
        s_where += ` and (rsp.year = '${last_year}' or (rsp.year = '${year}' and rsp.month >= '${s_version_month}'))`
    }else{
        s_where += ` and (rsp.year = '${last_year}' or (rsp.year = '${year}' and rsp.month = '${s_version_month}'))`
    }
    
    let sql = `select ${s_column} from rsp_wideview_view as rsp`

    // where, group by 추가
    sql += ` where ${s_where}`
    sql += ` group by ${s_group_by}`

    // sql 실행
    let a_rsp = await db.run(sql)

    let b_actual = a_rsp.reduce((sum,data) =>  sum += data.B_SECURED_MM_AMT_SUM,0) + a_rsp.reduce((sum,data) =>  sum += data.BILL_YEAR_AMT,0) + a_rsp.reduce((sum,data) =>  sum += data.INDIRECT_COST_YEAR,0)
    let b_forecast = b_actual + a_rsp.reduce((sum,data) =>  sum += data.B_UNSECURED_MM_AMT_SUM,0)
    
    if((s_type.includes('actual') && !b_actual) || (s_type.includes('forecast') && !b_forecast)){
        return []
    }

    const curr_rsp = a_rsp.filter(rsp => rsp.YEAR === year),
          last_rsp = a_rsp.filter(rsp => rsp.YEAR === last_year)
    
    let o_total={}
    let o_result = {}
    let o_sum_data = {}

    const a_key = Object.keys(curr_rsp[0])
    
    // sql 실행 데이터 결과값에 추가 
    if(s_type.includes('sys')){
        // 산식에 사용되는 key값 filter
        const a_filtered_key = a_key.filter(key => !['YEAR', 'ORG_ORDER','CCORG_CD', 'DIV_ID', 'HDQT_ID', 'TEAM_ID', 'DIV_NAME', 'HDQT_NAME', 'TEAM_NAME'].includes(key))
        
        curr_rsp.forEach(rsp => {
            let a_filtered_rsp_data = [];
            let org_flag;

            // rsp의 조직 레벨에 따른 flag값 설정
            if (!rsp["DIV_ID"]) {    // 기타일 때
                return;
            } else {
                // rsp의 team_id가 null이 아닐 경우 team, team_id가 null이고, hdqt_id가 null이 아닐 경우 hdqt, 그 외 div
                org_flag = !!rsp["TEAM_ID"] ? 'TEAM' : !!rsp["HDQT_ID"] ? 'HDQT' : 'DIV'

                // org_flag에 따른 데이터 filter
                a_filtered_rsp_data = curr_rsp.filter(oData => oData[`${org_flag}_ID`] === rsp[`${org_flag}_ID`]);
            }

            // org_flag에 따른 산식에 사용되는 컬럼 sum
            a_filtered_key.forEach(key => {
                o_sum_data[`${key}`] = a_filtered_rsp_data.reduce((sum,data) => sum += data[`${key}`],0);
            })

            // org_flag에 따라 조직정보 설정
            o_result[`${rsp.CCORG_CD}`] = {
                ccorg_cd: rsp.CCORG_CD,
                org_order: rsp.ORG_ORDER,
                div_id: rsp.DIV_ID,
                div_name: (org_flag === "DIV") ? `소계 : ${rsp.DIV_NAME}` : rsp.DIV_NAME,
                hdqt_id: rsp.HDQT_ID,
                hdqt_name: (org_flag === "DIV") ? `소계 : ${rsp.DIV_NAME}` : (org_flag === "HDQT") ? `소계 : ${rsp.HDQT_NAME}` : rsp.HDQT_NAME,
                team_id: rsp.TEAM_ID,
                team_name: (org_flag === "DIV") ? `소계 : ${rsp.DIV_NAME}` : (org_flag === "HDQT") ? `소계 : ${rsp.HDQT_NAME}` : rsp.TEAM_NAME
            }

            // s_type에 따른 return data 계산
            if(s_type.includes('detail')){
                for(let i = 1; i<=12; i++){
                    let secured_value = !(o_sum_data?.[`BUN_MM_M${i}_AMT`] ?? 0) ? 0 : (o_sum_data?.[`B_SECURED_MM_M${i}_AMT`] ?? 0)/o_sum_data[`BUN_MM_M${i}_AMT`]
                    let not_secured_value = !(o_sum_data?.[`BUN_MM_M${i}_AMT`] ?? 0) ? 0 : (o_sum_data?.[`B_UNSECURED_MM_M${i}_AMT`] ?? 0)/o_sum_data[`BUN_MM_M${i}_AMT`]

                    o_result[`${rsp.CCORG_CD}`][`m_${i}_data`] = i <= Number(month) ? secured_value : not_secured_value;
                }
            }else{
                o_result[`${rsp.CCORG_CD}`][`secured_value`] = !(o_sum_data?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.BUN_MM_AMT_SUM
                o_result[`${rsp.CCORG_CD}`][`not_secured_value`] = !(o_sum_data?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.BUN_MM_AMT_SUM
                o_result[`${rsp.CCORG_CD}`][`forecast_value`] = o_result[`${rsp.CCORG_CD}`][`secured_value`] + o_result[`${rsp.CCORG_CD}`][`not_secured_value`]
            }
        })

        // 객체 데이터를 배열로 변경
        const a_result = Object.values(o_result)
        
        aResult.push(...a_result)
    }else{
        
        // 3레벨 Ackerton 데이터 filter
        const curr_lv3_rsp = curr_rsp.filter(rsp => rsp.LV3_CCORG_CD === '610000'),
              last_lv3_rsp = last_rsp.filter(rsp => rsp.LV3_CCORG_CD === '610000');

        const curr_rohc_labor = curr_rsp.filter(rsp => rsp.LV3_CCORG_CD !== '610000'),
              last_rohc_labor = last_rsp.filter(rsp => rsp.LV3_CCORG_CD !== '610000')
        
        // total, Ackerton의 산식에 사용되는 데이터 sum
        a_key.forEach(key => {
            if(!['YEAR','CCORG_CD','NAME','LV3_CCORG_CD'].includes(key)){
                o_sum_data[`${key}`] = curr_rsp.reduce((sum,data) => sum += data[`${key}`],0)
                o_sum_data[`LAST_${key}`] = last_rsp.reduce((sum,data) => sum += data[`${key}`],0)
                o_sum_data[`LV3_${key}`] = curr_lv3_rsp.reduce((sum,data) => sum += data[`${key}`],0)
                o_sum_data[`LAST_LV3_${key}`] = last_lv3_rsp.reduce((sum,data) => sum += data[`${key}`],0)
            }
        })

        // total 데이터 계산
        o_total[`CCORG_CD`] = 'total'
        o_total[`NAME`] = '합계'
        o_total[`LV3_CCORG_CD`] = ''
        o_total[`MM_SECURED`] = !(o_sum_data?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.BUN_MM_AMT_SUM
        o_total[`MM_NOT_SECURED`] = !(o_sum_data?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.BUN_MM_AMT_SUM
        o_total[`MM_FORECAST`] = o_total[`MM_SECURED`] + o_total[`MM_NOT_SECURED`]
        o_total[`MM_LAST_SECURED`] = !(o_sum_data?.LAST_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_BUN_MM_AMT_SUM
        o_total[`MM_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_BUN_MM_AMT_SUM
        o_total[`MM_LAST_FORECAST`] = o_total[`MM_LAST_SECURED`] + o_total[`MM_LAST_NOT_SECURED`]
        o_total[`COST_SECURED`] = !(o_sum_data?.TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.BILL_YEAR_AMT ?? 0) + (o_sum_data?.INDIRECT_COST_YEAR ?? 0))/o_sum_data.TOTAL_YEAR_AMT
        o_total[`COST_NOT_SECURED`] = !(o_sum_data?.TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.TOTAL_YEAR_AMT
        o_total[`COST_FORECAST`] = o_total[`COST_SECURED`] + o_total[`COST_NOT_SECURED`]
        o_total[`COST_LAST_SECURED`] = !(o_sum_data?.LAST_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LAST_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LAST_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LAST_TOTAL_YEAR_AMT
        o_total[`COST_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LAST_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_TOTAL_YEAR_AMT
        o_total[`COST_LAST_FORECAST`] = o_total[`COST_LAST_SECURED`] + o_total[`COST_LAST_NOT_SECURED`]

        // s_type에 actual(실적)이 포함되어 있을 경우 월 누계 데이터 계산
        if(s_type.includes('actual')){
            o_total[`MM_M_SECURED`] = !(o_sum_data?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.M_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.M_BUN_MM_AMT_SUM
            o_total[`MM_M_NOT_SECURED`] = !(o_sum_data?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.M_BUN_MM_AMT_SUM
            o_total[`MM_M_FORECAST`] = o_total[`MM_M_SECURED`] + o_total[`MM_M_NOT_SECURED`]
            o_total[`MM_M_LAST_SECURED`] = !(o_sum_data?.LAST_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_M_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_M_BUN_MM_AMT_SUM
            o_total[`MM_M_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_M_BUN_MM_AMT_SUM
            o_total[`MM_M_LAST_FORECAST`] = o_total[`MM_M_LAST_SECURED`] + o_total[`MM_M_LAST_NOT_SECURED`]
            o_total[`COST_M_SECURED`] = !(o_sum_data?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.M_BILL_YEAR_AMT ?? 0) + (o_sum_data?.M_INDIRECT_COST_YEAR ?? 0))/o_sum_data.M_TOTAL_YEAR_AMT
            o_total[`COST_M_NOT_SECURED`] = !(o_sum_data?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.M_TOTAL_YEAR_AMT
            o_total[`COST_M_FORECAST`] = o_total[`COST_M_SECURED`] + o_total[`COST_M_NOT_SECURED`]
            o_total[`COST_M_LAST_SECURED`] = !(o_sum_data?.LAST_M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LAST_M_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LAST_M_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LAST_M_TOTAL_YEAR_AMT
            o_total[`COST_M_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_M_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LAST_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_M_TOTAL_YEAR_AMT
            o_total[`COST_M_LAST_FORECAST`] = o_total[`COST_M_LAST_SECURED`] + o_total[`COST_M_LAST_NOT_SECURED`]
        }

        if(s_type === 'actual'){
            o_total['ROHC_LABOR'] = curr_rohc_labor.reduce((sum,data) => sum += data.ROHC_LABOR,0)
            o_total['M_ROHC_LABOR'] = curr_rohc_labor.reduce((sum,data) => sum += data.M_ROHC_LABOR,0)
            o_total['LAST_ROHC_LABOR'] = last_rohc_labor.reduce((sum,data) => sum += data.ROHC_LABOR,0)
            o_total['LAST_M_ROHC_LABOR'] = last_rohc_labor.reduce((sum,data) => sum += data.M_ROHC_LABOR,0)
        }else if(s_type === 'forecast'){
            o_total['ROHC_LABOR'] = curr_rohc_labor.reduce((sum,data) => sum += data.ROHC_LABOR,0)
            o_total['LAST_ROHC_LABOR'] = last_rohc_labor.reduce((sum,data) => sum += data.ROHC_LABOR,0)
        }
        
        // return 계산
        curr_rsp.forEach(rsp => {
            // Ackerton 데이터 계산
            if(['lv1','lv2'].includes(org_level) && rsp.LV3_CCORG_CD === '610000'){
                if(!o_result[`${rsp.LV3_CCORG_CD}`]){
                    o_result[`${rsp.LV3_CCORG_CD}`]={}
                    o_result[`${rsp.LV3_CCORG_CD}`][`CCORG_CD`] = rsp?.CCORG_CD ?? ''
                    o_result[`${rsp.LV3_CCORG_CD}`][`NAME`] = rsp?.NAME ?? ''
                    o_result[`${rsp.LV3_CCORG_CD}`][`LV3_CCORG_CD`] = rsp?.LV3_CCORG_CD ?? '610000'
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_SECURED`] = !(o_sum_data?.LV3_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LV3_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_BUN_MM_AMT_SUM
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_NOT_SECURED`] = !(o_sum_data?.LV3_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LV3_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_BUN_MM_AMT_SUM
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`MM_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`MM_NOT_SECURED`]
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_LAST_SECURED`] = !(o_sum_data?.LAST_LV3_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_LV3_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_BUN_MM_AMT_SUM
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_LV3_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_LV3_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_BUN_MM_AMT_SUM
                    o_result[`${rsp.LV3_CCORG_CD}`][`MM_LAST_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`MM_LAST_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`MM_LAST_NOT_SECURED`]
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_SECURED`] = !(o_sum_data?.LV3_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LV3_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LV3_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LV3_TOTAL_YEAR_AMT
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_NOT_SECURED`] = !(o_sum_data?.LV3_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LV3_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_TOTAL_YEAR_AMT
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`COST_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`COST_NOT_SECURED`]
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_LAST_SECURED`] = !(o_sum_data?.LAST_LV3_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LAST_LV3_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LAST_LV3_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LAST_LV3_TOTAL_YEAR_AMT
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_LV3_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LAST_LV3_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_TOTAL_YEAR_AMT
                    o_result[`${rsp.LV3_CCORG_CD}`][`COST_LAST_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`COST_LAST_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`COST_LAST_NOT_SECURED`]
                    if(s_type.includes('actual')){
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_SECURED`] = !(o_sum_data?.LV3_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LV3_M_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_M_BUN_MM_AMT_SUM
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_NOT_SECURED`] = !(o_sum_data?.LV3_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LV3_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_M_BUN_MM_AMT_SUM
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_NOT_SECURED`]
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_LAST_SECURED`] = !(o_sum_data?.LAST_LV3_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_LV3_M_B_SECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_M_BUN_MM_AMT_SUM
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_LV3_M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_sum_data?.LAST_LV3_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_M_BUN_MM_AMT_SUM
                        o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_LAST_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_LAST_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`MM_M_LAST_NOT_SECURED`]
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_SECURED`] = !(o_sum_data?.LV3_M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LV3_M_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LV3_M_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LV3_M_TOTAL_YEAR_AMT
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_NOT_SECURED`] = !(o_sum_data?.LV3_M_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LV3_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LV3_M_TOTAL_YEAR_AMT
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_NOT_SECURED`]
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_LAST_SECURED`] = !(o_sum_data?.LAST_LV3_M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_sum_data?.LAST_LV3_M_BILL_YEAR_AMT ?? 0) + (o_sum_data?.LAST_LV3_M_INDIRECT_COST_YEAR ?? 0))/o_sum_data.LAST_LV3_M_TOTAL_YEAR_AMT
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_LAST_NOT_SECURED`] = !(o_sum_data?.LAST_LV3_M_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_sum_data?.LAST_LV3_M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_sum_data.LAST_LV3_M_TOTAL_YEAR_AMT
                        o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_LAST_FORECAST`] = o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_LAST_SECURED`] + o_result[`${rsp.LV3_CCORG_CD}`][`COST_M_LAST_NOT_SECURED`]
                    }
                }
            }else{
                // Ackerton 이 아닌 데이터 계산
                let o_last_rsp = last_rsp.find(o_rsp => o_rsp.CCORG_CD === rsp.CCORG_CD)
                if(!o_result[`${rsp.CCORG_CD}`]){
                    o_result[`${rsp.CCORG_CD}`]={}
                    o_result[`${rsp.CCORG_CD}`][`CCORG_CD`] = rsp?.CCORG_CD ?? ''
                    o_result[`${rsp.CCORG_CD}`][`NAME`] = rsp?.NAME ?? ''
                    o_result[`${rsp.CCORG_CD}`][`LV3_CCORG_CD`] = rsp?.LV3_CCORG_CD ?? ''
                    o_result[`${rsp.CCORG_CD}`][`MM_SECURED`] = !(rsp?.BUN_MM_AMT_SUM ?? 0) ? 0 : (rsp?.B_SECURED_MM_AMT_SUM ?? 0)/rsp.BUN_MM_AMT_SUM
                    o_result[`${rsp.CCORG_CD}`][`MM_NOT_SECURED`] = !(rsp?.BUN_MM_AMT_SUM ?? 0) ? 0 : (rsp?.B_UNSECURED_MM_AMT_SUM ?? 0)/rsp.BUN_MM_AMT_SUM
                    o_result[`${rsp.CCORG_CD}`][`MM_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`MM_SECURED`] + o_result[`${rsp.CCORG_CD}`][`MM_NOT_SECURED`]
                    o_result[`${rsp.CCORG_CD}`][`MM_LAST_SECURED`] = !(o_last_rsp?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_last_rsp?.B_SECURED_MM_AMT_SUM ?? 0)/o_last_rsp.BUN_MM_AMT_SUM
                    o_result[`${rsp.CCORG_CD}`][`MM_LAST_NOT_SECURED`] = !(o_last_rsp?.BUN_MM_AMT_SUM ?? 0) ? 0 : (o_last_rsp?.B_UNSECURED_MM_AMT_SUM ?? 0)/o_last_rsp.BUN_MM_AMT_SUM
                    o_result[`${rsp.CCORG_CD}`][`MM_LAST_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`MM_LAST_SECURED`] + o_result[`${rsp.CCORG_CD}`][`MM_LAST_NOT_SECURED`]
                    o_result[`${rsp.CCORG_CD}`][`COST_SECURED`] = !(rsp?.TOTAL_YEAR_AMT ?? 0) ? 0 : ((rsp?.BILL_YEAR_AMT ?? 0) + (rsp?.INDIRECT_COST_YEAR ?? 0))/rsp.TOTAL_YEAR_AMT
                    o_result[`${rsp.CCORG_CD}`][`COST_NOT_SECURED`] = !(rsp?.TOTAL_YEAR_AMT ?? 0) ? 0 : (rsp?.B_UNSECURED_MM_AMT_SUM ?? 0)/rsp.TOTAL_YEAR_AMT
                    o_result[`${rsp.CCORG_CD}`][`COST_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`COST_SECURED`] + o_result[`${rsp.CCORG_CD}`][`COST_NOT_SECURED`]
                    o_result[`${rsp.CCORG_CD}`][`COST_LAST_SECURED`] = !(o_last_rsp?.TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_last_rsp?.BILL_YEAR_AMT ?? 0) + (o_last_rsp?.INDIRECT_COST_YEAR ?? 0))/o_last_rsp.TOTAL_YEAR_AMT
                    o_result[`${rsp.CCORG_CD}`][`COST_LAST_NOT_SECURED`] = !(o_last_rsp?.TOTAL_YEAR_AMT ?? 0) ? 0 : (rsp?.B_UNSECURED_MM_AMT_SUM ?? 0)/o_last_rsp.TOTAL_YEAR_AMT
                    o_result[`${rsp.CCORG_CD}`][`COST_LAST_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`COST_LAST_SECURED`] + o_result[`${rsp.CCORG_CD}`][`COST_LAST_NOT_SECURED`]
                    if(s_type.includes('actual')){
                        o_result[`${rsp.CCORG_CD}`][`MM_M_SECURED`] = !(rsp?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (rsp?.M_B_SECURED_MM_AMT_SUM ?? 0)/rsp.M_BUN_MM_AMT_SUM
                        o_result[`${rsp.CCORG_CD}`][`MM_M_NOT_SECURED`] = !(rsp?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (rsp?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/rsp.M_BUN_MM_AMT_SUM
                        o_result[`${rsp.CCORG_CD}`][`MM_M_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`MM_M_SECURED`] + o_result[`${rsp.CCORG_CD}`][`MM_M_NOT_SECURED`]
                        o_result[`${rsp.CCORG_CD}`][`MM_M_LAST_SECURED`] = !(o_last_rsp?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_last_rsp?.M_B_SECURED_MM_AMT_SUM ?? 0)/o_last_rsp.M_BUN_MM_AMT_SUM
                        o_result[`${rsp.CCORG_CD}`][`MM_M_LAST_NOT_SECURED`] = !(o_last_rsp?.M_BUN_MM_AMT_SUM ?? 0) ? 0 : (o_last_rsp?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_last_rsp.M_BUN_MM_AMT_SUM
                        o_result[`${rsp.CCORG_CD}`][`MM_M_LAST_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`MM_M_LAST_SECURED`] + o_result[`${rsp.CCORG_CD}`][`MM_M_LAST_NOT_SECURED`]
                        o_result[`${rsp.CCORG_CD}`][`COST_M_SECURED`] = !(rsp?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((rsp?.M_BILL_YEAR_AMT ?? 0) + (rsp?.M_INDIRECT_COST_YEAR ?? 0))/rsp.M_TOTAL_YEAR_AMT
                        o_result[`${rsp.CCORG_CD}`][`COST_M_NOT_SECURED`] = !(rsp?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : (rsp?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/rsp.M_TOTAL_YEAR_AMT
                        o_result[`${rsp.CCORG_CD}`][`COST_M_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`COST_M_SECURED`] + o_result[`${rsp.CCORG_CD}`][`COST_M_NOT_SECURED`]
                        o_result[`${rsp.CCORG_CD}`][`COST_M_LAST_SECURED`] = !(o_last_rsp?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : ((o_last_rsp?.M_BILL_YEAR_AMT ?? 0) + (o_last_rsp?.M_INDIRECT_COST_YEAR ?? 0))/o_last_rsp.M_TOTAL_YEAR_AMT
                        o_result[`${rsp.CCORG_CD}`][`COST_M_LAST_NOT_SECURED`] = !(o_last_rsp?.M_TOTAL_YEAR_AMT ?? 0) ? 0 : (o_last_rsp?.M_B_UNSECURED_MM_AMT_SUM ?? 0)/o_last_rsp.M_TOTAL_YEAR_AMT
                        o_result[`${rsp.CCORG_CD}`][`COST_M_LAST_FORECAST`] = o_result[`${rsp.CCORG_CD}`][`COST_M_LAST_SECURED`] + o_result[`${rsp.CCORG_CD}`][`COST_M_LAST_NOT_SECURED`]
                    }
                }
            }
        })

        // 객체 데이터를 배열로 변경
        const a_result = Object.values(o_result)
        if(['actual','forecast'].includes(s_type)){
            aResult.push(o_total)
        }else{
            aResult.push({total:o_total, br:a_result})
        }
    }

    return aResult
}