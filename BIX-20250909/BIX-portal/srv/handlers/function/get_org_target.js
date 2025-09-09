/**
 * 연간 목표 데이터
 * a_target_list = [
        '매출','마진액','공헌이익','BR (MM)','RoHC','BR (Cost)','Offshoring','DT매출'
        ,'Non-MM','SG&A','영업이익','전사영업이익','총액 인건비','인건비','투자비','경비'
 * ]
 */

module.exports = async function (req, year, a_target_list, type) {
    // cds 모듈을 통한 DB 커넥트
    const db = await cds.connect.to('db');
    /**
     * common.org_full_level_view [조직정보]
     */
    const org_full_level = db.entities('common').org_full_level_view;
    /**
     * common.annual_target [연단위 목표 테이블]
     */
    const target = db.entities('common').annual_target;
    /**
     * common.dt_task_view [DT과제 정보]
     */
    const dt_task = db.entities('common').dt_task_view
    /**
     * common.account_view [Account 정보]
     */
    const account = db.entities('common').account_view
    // type 파마미터에 따른 target_type 설정
    const s_type = type === 'org' ? 'ccorg_cd' : type === 'account' ? 'biz_tp_account_cd' : type === 'dt' ? 'dgtr_task_cd' : 'sub_company'
    // 전체 목표 ITEM
    const a_item = [
        { value: 'A01', name: '매출', target: 'target_sale' },  // target_sale_amt // A02 : target_margin_rate
        { value: 'A03', name: '마진액', target: 'target_margin' },  // target_margin_amt
        { value: 'A04', name: '공헌이익', target: 'target_cont_profit' },  // target_cont_margin_amt
        { value: 'A05', name: 'BR (MM)', target: 'target_br_mm' },  // target_br_mm_amt
        { value: 'A06', name: 'RoHC', target: 'target_rohc' },  // target_rohc
        { value: 'A07', name: 'BR (Cost)', target: 'target_br_cost' },  // target_br_cost_amt
        { value: 'B01', name: 'Offshoring', target: 'target_offshoring' },  // offshore_target_amt
        { value: 'B02', name: 'DT매출', target: 'target_dt_sale' },  // dt_target_sale_amt
        { value: 'B04', name: 'Non-MM', target: 'target_non_mm' },  // non_mm_target_sale_amt
        { value: 'C01', name: 'SG&A', target: 'target_sga' },  // sga_target_amt
        { value: 'C02', name: '영업이익', target: 'target_sale_profit' },  // profit_target_amt
        { value: 'C03', name: '전사영업이익', target: 'target_total_profit' },  // total_profit_target_amt
        { value: 'C04', name: '총액 인건비', target: 'target_total_labor' },  // total_labor_target_amt
        { value: 'C05', name: '인건비', target: 'target_labor' },  // labor_target_amt
        // {value:'C06',name:'투자비',target:'target_invest'},  // invest_target_amt
        { value: 'C07', name: '경비', target: 'target_expense' },  // expense_target_amt
        { value: 'C08', name: '전사SG&A', target: 'target_total_sga' },
    ]

    let a_target_item = []

    // a_target_list 파라미터에 있는 데이터에 다른 필요한 목표 item 설정
    a_target_list.forEach(target => {
        // 마진율 value('A03')값이 있을때 매출,마진에 대해서 a_target_list에 없는 목표 추가
        if(target === 'A02'){
            if(!a_target_list.includes('A01')){
                let o_find_item = a_item.find(item => item.value === 'A01') //매출
                a_target_item.push(o_find_item)
            }
            if(!a_target_list.includes('A03')){
                let o_find_item = a_item.find(item => item.value === 'A03') // 마진
                a_target_item.push(o_find_item)
            }
        }else{
            let o_find_item = a_item.find(item => item.value === target)
            a_target_item.push(o_find_item)
        }
    })
    let s_tag = req.data?.tag ?? 'C'
    /**
     * 연간목표 조회 컬럼
     * 목표 코드, 목표 대상의 코드, 목표값, 전사기준 집계여부
     * 조건 - 목표 대상, 연도
     */
    const target_columns = [
        'target_cd',
        'target_type_cd',
        'ifnull(target_val,0) as target_val',
        'ifnull(is_total_calc,false) as is_total_calc'
    ]
    const target_where = { target_type: s_type, year: String(year) }

    // 조직별 목표
    if(type === 'org'){
        // DB 쿼리 실행 (병렬)
        const [org_data, target_data] = await Promise.all([
            SELECT.from(org_full_level).where({ org_id: { '!=': null }, team_id: null }).orderBy(`org_order`),
            SELECT.from(target).columns(target_columns).where(target_where),
        ]);
        
        let a_tree = [];
        let o_look_up = [];
        // 조직정보 데이터 컬럼 배열
        let a_org_keys = Object.keys(org_data[0])

        // 조직정보에 목표값을 추가하고 tree데이터 형태로 변경
        org_data.forEach(org => {
            const org_target = target_data.filter(target => target.target_type_cd === org.org_ccorg_cd)
            a_target_item.forEach(item => {
                // 조직 ccorg 코드로 filter된 데이터 중 필요한 목표값을 찾음
                const o_target = org_target.find(target => target.target_cd === item.value);

                org[`${item.target}`] = o_target?.target_val ?? 0 // DB 목표 데이터
                org[`new_${item.target}`] = (o_target?.is_total_calc ?? false) ? (o_target?.target_val ?? 0) : 0 // 데이터 변경여부 확인을 위해서 사용되는 컬럼
                org[`${item.target}_total_yn`] = o_target?.is_total_calc ?? false // 전사기준 포함여부
            })
            o_look_up[org.org_id] = { ...org, children: [] };

            // 조직의 부모조직이 있고, o_look_up에 부모조직 데이터가 있을 경우 해당 부모조직의 하위로 데이터 추가
            if (org.org_parent !== null && o_look_up[org.org_parent]) {
                o_look_up[org.org_parent].children.push(o_look_up[org.org_id]);
            } else { // 없을 경우 o_look_up에 추가
                a_tree.push(o_look_up[org.org_id]);
            }
        })
        
        /**
         * 하위조직 목표 합계 Function
         * @param {Object} a_data 
         * @param {String} s_target 
         * @returns 
         */
        function sum_target(a_data, s_target) {
            // 데이터의 전사기준 포함여부 = true일 경우 해당 목표값 return, 하위조직이 있을경우 function 실행
            if(a_data[`${s_target}_total_yn`]){
                a_data[`new_${s_target}`] = Math.floor(a_data[`new_${s_target}`]*100)/100; //소수점 2번째자리까지만 나타나게함
                if(a_data.children.length){
                    a_data.children.forEach(child => {
                        sum_target(child, s_target);
                    })
                }
                return Math.floor(a_data[`new_${s_target}`]*100)/100;
            }else if(!a_data[`${s_target}_total_yn`] && !!a_data.children.length){ // 데이터의 전사기준 포함여부 = false이고, 하위조직이 있을 경우 하위조직의 목표합계값 return
                a_data[`new_${s_target}`] = a_data.children.reduce((sum, child) => {
                    return (Math.floor(sum*100) + Math.floor(sum_target(child, s_target)*100))/100; //소수점 2번째자리까지만 나타나게함
                }, 0);
                return a_data[`new_${s_target}`];
            }else{ // 데이터의 전사기준 포함여부 = false이고, 하위조직이 없을 경우 0 return
                return 0
            }
        }
    
        // tree데이터를 하위조직 목표 합계 계산
        a_tree.forEach(data => {
            a_target_item.forEach(item => {
                sum_target(data, item.target)
            })
        })
        
        /**
         * tree데이터를 일반 배열로 변경하는 Function
         * @param {Object} a_data tree 데이터
         * @param {Array} a_flat 결과값을 담는 배열
         */
        function set_flat_data(a_data, a_flat) {
            let o_temp = {}
            a_target_item.forEach(item => {
                // 부문, 본부레벨일 경우 전사기준 포함여부가 false이거나, 변경여부를 확인하기 위한 데이터가 0일 경우 db데이터로 설정
                if((a_data.div_id || a_data.hdqt_id) && !a_data[`new_${item.target}`]){
                    a_data[`new_${item.target}`] = a_data[`${item.target}`]
                }
                // 마진율 계산을 위해서 추가된 매출, 마진 목표값일 경우 return
                if((item.value === 'A01' && !a_target_list.includes('A01')) || (item.value === 'A03' && !a_target_list.includes('A03'))) return
                o_temp[`${item.target}`] = Number(a_data[`new_${item.target}`])
            })
            // 마진율 계산
            if(a_target_list.includes('A02')){
                o_temp[`target_margin_rate`] = a_data[`new_target_sale`] === 0 ? 0 : (Number(a_data[`new_target_margin`])/Number(a_data[`new_target_sale`])*100)
            }

            // 조직데이터 추가
            a_org_keys.forEach(key => {
                o_temp[`${key}`] = a_data[`${key}`]
            })
            // 결과값에 추가
            a_flat.push(o_temp)

            // 조직이 하위조직이 있을 경우 function실행
            if (!!a_data.children.length) {
                a_data.children.forEach(child => {
                    set_flat_data(child, a_flat)
                })
            }
        }
    
        let a_flat = []
    
        // tree형태의 데이터를 flat데이터로 변경
        a_tree.forEach(data => {
            set_flat_data(data, a_flat)
        })
    
        return a_flat
    }else if(type === 'account'){ // Account 별 목표

        // DB 쿼리 실행 (병렬)
        const [type_data, target_data] = await Promise.all([
            SELECT.from(account).columns(['biz_tp_account_cd','biz_tp_account_nm','sort_order']).where({'tag' : s_tag}).orderBy({'sort_order':true}),
            SELECT.from(target).columns(target_columns).where(target_where),
        ]);
        
        // Target데이터의 목표 대상의 코드(Account코드)로 이루어진 배열 생성
        let a_target_cd = [...new Set(target_data.map(target => target.target_type_cd))]
        
        // Account별 목표값 정리
        let o_result = {};
        a_target_cd.forEach(target_cd => {
            o_result[`${target_cd}`]={}
            // 목표 대상의 코드에 맞는 Account 정보 찾음
            let o_type = type_data.find(data => data.biz_tp_account_cd === target_cd)

            // 목표 데이터 중 Account코드에 맞는 데이터 filter
            let a_target = target_data.filter(target => target.target_type_cd === target_cd)

            // Account 정보 설정
            o_result[`${target_cd}`]['biz_tp_account_nm'] = o_type?.biz_tp_account_nm ?? target_cd // Account 명이 없을 경우 Account 코드로 설정
            o_result[`${target_cd}`][`biz_tp_account_cd`] = target_cd

            // a_target_list에 있는 필요한 목표값 데이터만 설정
            a_target_item.forEach(item => {
                let o_item = a_target.find(target => item.value === target.target_cd)
                o_result[`${target_cd}`][`${item.target}`] = o_item?.target_val ?? 0
                o_result[`${target_cd}`][`${item.target}_total_yn`] = o_item?.is_total_calc ?? false
            })

            // 마진율 계산
            if(a_target_list.includes('A02')){
                o_result[`${target_cd}`][`target_margin_rate`] = o_result[`${target_cd}`][`target_sale`] === 0 ? 0 : (Number(o_result[`${target_cd}`]?.[`target_margin`]??0)/Number(o_result[`${target_cd}`][`target_sale`])*100)
            }
        })

        // 객체 데이터를 배열로 변경
        let a_result = Object.values(o_result)

        return a_result

    }else if(type === 'dt'){ // DT과제별 목표
        // DB 쿼리 실행 (병렬)
        const [type_data, target_data] = await Promise.all([
            SELECT.from(dt_task).columns(['dgtr_task_cd','dgtr_task_nm','sort_order']).where({'tag' : s_tag}).orderBy({'sort_order':true}),
            SELECT.from(target).columns(target_columns).where(target_where),
        ]);
        
        // Target데이터의 목표 대상의 코드(DT과제 코드)로 이루어진 배열 생성
        let a_target_cd = [...new Set(target_data.map(target => target.target_type_cd))]
        
        // DT과제별 목표값 정리
        let o_result = {};
        a_target_cd.forEach(target_cd => {
            o_result[`${target_cd}`]={}

            // 목표 대상의 코드에 맞는 DT과제 정보 찾음
            let o_type = type_data.find(data => data.dgtr_task_cd === target_cd)
            
            // 목표 데이터 중 DT과제 코드에 맞는 데이터 filter
            let a_target = target_data.filter(target => target.target_type_cd === target_cd) // DT과제명이 없을 경우 DT과제 코드로 설정
            
            // DT과제 정보 설정
            o_result[`${target_cd}`]['dgtr_task_nm'] = o_type?.dgtr_task_nm ?? target_cd
            o_result[`${target_cd}`][`dgtr_task_cd`] = target_cd
            
            // a_target_list에 있는 필요한 목표값 데이터만 설정
            a_target_item.forEach(item => {
                let o_item = a_target.find(target => item.value === target.target_cd)
                o_result[`${target_cd}`][`${item.target}`] = o_item?.target_val ?? 0
                o_result[`${target_cd}`][`${item.target}_total_yn`] = o_item?.is_total_calc ?? false
            })
            
            // 마진율 계산
            if(a_target_list.includes('A02')){
                o_result[`${target_cd}`][`target_margin_rate`] = o_result[`${target_cd}`][`target_sale`] === 0 ? 0 : (Number(o_result[`${target_cd}`]?.[`target_margin`]??0)/Number(o_result[`${target_cd}`][`target_sale`])*100)
            }
        })
        
        // 객체 데이터를 배열로 변경
        let a_result = Object.values(o_result)

        return a_result

    }else if(type === 'sub'){ // 자회사별 목표
        // DB 쿼리 실행 (병렬)
        const [type_data, target_data] = await Promise.all([
            SELECT.from(org_full_level).where({ org_id: { '!=': null }, team_id: null, org_tag: s_tag }).orderBy(`org_order`),
            SELECT.from(target).columns(target_columns).where(target_where),
        ]);
        
        // Target데이터의 목표 대상의 코드(자회사 ccorg 코드)로 이루어진 배열 생성
        let a_target_cd = [...new Set(target_data.map(target => target.target_type_cd))]
        
        // 자회사별 목표값 정리
        let o_result = {};
        a_target_cd.forEach(target_cd => {
            o_result[`${target_cd}`]={}

            // 목표 대상의 코드에 맞는 조직 정보 찾음
            let o_type = type_data.find(data => data.org_ccorg_cd === target_cd)
            
            // 목표 데이터 중 자회사 ccorg 코드에 맞는 데이터 filter
            let a_target = target_data.filter(target => target.target_type_cd === target_cd)

            // 조직 정보 설장
            o_result[`${target_cd}`]['org_name'] = o_type?.org_name ?? target_cd
            o_result[`${target_cd}`][`ccorg_cd`] = target_cd
            
            // a_target_list에 있는 필요한 목표값 데이터만 설정
            a_target_item.forEach(item => {
                let o_item = a_target.find(target => item.value === target.target_cd)
                o_result[`${target_cd}`][`${item.target}`] = o_item?.target_val ?? 0
                o_result[`${target_cd}`][`${item.target}_total_yn`] = o_item?.is_total_calc ?? false
            })
            
            // 마진율 계산
            if(a_target_list.includes('A02')){
                o_result[`${target_cd}`][`target_margin_rate`] = o_result[`${target_cd}`][`target_sale`] === 0 ? 0 : (Number(o_result[`${target_cd}`][`target_margin`])/Number(o_result[`${target_cd}`][`target_sale`])*100)
            }
        })
        
        // 객체 데이터를 배열로 변경
        let a_result = Object.values(o_result)

        return a_result
    }
}