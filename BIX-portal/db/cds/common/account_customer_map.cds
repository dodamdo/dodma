/**
 * 수정일 : 250516
 */
using {managed} from '@sap/cds/common';

namespace common;

entity account_customer_map : managed {
    key cstco_cd          : String(18)          @title: '고객 코드';
        biz_tp_account_cd : String(30) not null @title: 'Account 코드';
        cstco_nm          : String(100)         @title: '고객사 명';
        customer_exist_yn : Boolean             @title: '고객코드 존재여부';
}

extend account_customer_map with {
    relsco_yn : Boolean = case
                              when substring(
                                       biz_tp_account_cd, 1, 2
                                   ) = 'IN'
                                   then true
                              else false
                          end
}
