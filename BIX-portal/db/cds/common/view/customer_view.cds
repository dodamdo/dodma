using common.customer as common_customer from '../../common/customer';

namespace common;

view customer_view as
    select from common_customer
    where
        ver_detail.tag = 'C';
