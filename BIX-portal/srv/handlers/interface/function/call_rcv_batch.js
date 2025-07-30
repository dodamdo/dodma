/**
 * RCV IS인터페이스 API 호출 or ERP I/F API 호출 + I/F RCV 프로시저 실행 공통함수
 */

const { executeHttpRequest } = require('@sap-cloud-sdk/http-client');
const insert_if_log = require('./function/insert_if_log');

module.exports = async function (RCV_PARAM) {
    // 트랜젝션 실행

    let destinationName = '';
    if (RCV_PARAM.is_yn) {
        destinationName = 'ERP_IT_CAP'
    } else {
        destinationName = 'ERP_HTTP_DEST'
    }
    let oRequestInfo = { destinationName: `${destinationName}` };
    if (process.env.NODE_ENV !== 'production') {
        oRequestInfo = { url: 'http://localhost:5000' }
    }

    // IS API 호출 방식
    if (RCV_PARAM.is_yn) {
        let oData = {
            VER: ver_no
        };
        if (RCV_PARAM.api_parameter === 'YEAR_MONTH') {
            oData = { ...oData, 'YEAR_MONTH': `${year}${month}` }
            if (cust_param) oData['YEAR_MONTH'] = cust_param;
        } else if (RCV_PARAM.api_parameter === 'cal_dt__c') {
            const cal_dt = sfdc_year.slice(2, 4) + sfdc_month + sfdc_date + '001';
            oData = { ...oData, 'cal_dt__c': `${cal_dt}` }
            if (cust_param) oData['cal_dt__c'] = cust_param;
        }

        return await executeHttpRequest(
            oRequestInfo,
            {
                method: 'post',
                url: RCV_PARAM.api,
                data: oData
            },
            {
                fetchCsrfToken: true
            }
        ).then(res => {
            // 200 ok 로 에러메시지가 넘어오는 경우..
            if (res.data.returnCode === 'E') {
                insert_if_log(ver_no, RCV_PARAM.if_step, RCV_PARAM.source, RCV_PARAM.table_name, RCV_PARAM.procedure_name, false, res.data?.message.slice(0, 500), null);
                throw new Error(err);
            }
        }).catch(err => {
            if (err.status === 500) {
                insert_if_log(ver_no, RCV_PARAM.if_step, RCV_PARAM.source, RCV_PARAM.table_name, RCV_PARAM.procedure_name, false, err.response?.data?.message?.slice(0, 500), err.response?.data?.message.match(/\[(\d+)\]/)?.[1] ?? null);
                throw new Error(err.response?.data?.message);
            } else {
                let err_text = err.request.path + ' -- ' + err.request.method + ' -- ' + err.message + ' -- ' + err.stack;
                insert_if_log(ver_no, RCV_PARAM.if_step, RCV_PARAM.source, RCV_PARAM.table_name, RCV_PARAM.procedure_name, false, err_text.slice(0, 500), null);
                throw new Error(err_text);
            }
        });

        // 페이징 데이터 병렬 요청 후 수행 (ERP)
    } else {
        const requestData = async (sURL) => {

            const response = await executeHttpRequest(
                oRequestInfo,
                {
                    method: 'get',
                    url: sURL,
                    headers: {
                        Accept: 'application/json'
                    }
                },
                {
                    fetchCsrfToken: true
                }
            );

            const IF_JSONDATA = [];

            // erp odata v4 응답구조 data: { value: [] }
            IF_JSONDATA.push(response.data.value);

            const IF_STRING_JSON = JSON.stringify({ "DATA": IF_JSONDATA.flat() });

            // 첫번째 프로시저 실행
            // 인자값은 변수만 <파라미터명> => ${<변수명>} 양식 가능, json 데이터는 <파라미터명> => ? , [변수명]
            await tx_rcv.run(`CALL ${RCV_PARAM.procedure_name}( VER => '${ver_no}', JSONDATA => ? )`, [IF_STRING_JSON])
                .catch(err => {
                    insert_if_log(ver_no, RCV_PARAM.if_step, RCV_PARAM.source, RCV_PARAM.table_name, RCV_PARAM.procedure_name, false, err.message?.slice(0, 500), err.code);
                    throw new Error(err.message);
                });
        }

        const call_list = [];

        const dataCount = await executeHttpRequest(
            oRequestInfo,
            {
                method: 'get',
                url: RCV_PARAM.api + '/$count',
                headers: {
                    Accept: 'application/json'
                }
            },
            {
                fetchCsrfToken: true
            }
        );

        if (RCV_PARAM.api_parameter) {
            RCV_PARAM.api = RCV_PARAM.api + "?" + RCV_PARAM.api_parameter.replace("YYYY", `'${year}'`).replace("MM", `'${month}'`);
            if (cust_param) RCV_PARAM.api = RCV_PARAM.api + "?" + RCV_PARAM.api_parameter.replace("YYYY", cust_param.substr(0, 4)).replace("MM", cust_param.substr(4, 2));
            // RCV_PARAM.api = RCV_PARAM.api + "?$filter=(Gjahr eq '2025' and Monat eq '5') or (Gjahr eq '2024' and Monat eq '13')";
        }

        const paging_size = 1000;
        for (let i = 0; i < dataCount.data / paging_size; i++) {
            let sPath = RCV_PARAM.api;
            if (RCV_PARAM.api_parameter) {
                sPath = RCV_PARAM.api + '&$top=' + paging_size + '&$skip=' + i * paging_size;
            } else {
                sPath = RCV_PARAM.api + '?$top=' + paging_size + '&$skip=' + i * paging_size;
            }
            call_list.push(sPath);
        }

        const paging_result = await Promise.allSettled(call_list.map(pageUri => requestData(pageUri)))
        if (paging_result.filter(o => o.status === 'rejected').length > 0) {
            // 에러메시지 정리
            throw new Error(paging_result.filter(o => o.status === 'rejected')[0].reason.message + ' ' + paging_result.filter(o => o.status === 'rejected')[0].reason?.response?.statusText);
        }
    }
}