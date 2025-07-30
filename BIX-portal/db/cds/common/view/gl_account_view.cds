using common.gl_account as common_gl_account from '../../common/gl_account';

namespace common;

view gl_account_view as
    select from common_gl_account
    where
        ver_detail.tag = 'C';
