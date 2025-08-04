using common.commitment_item as common_commitment_item from '../../common/commitment_item';

namespace common;

view commitment_item_view as
    select from common_commitment_item
    where
        ver_detail.tag = 'C';
