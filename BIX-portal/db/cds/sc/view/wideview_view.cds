using sc.wideview as sc_wideview from '../wideview';

namespace sc;

view wideview_view as
    select from sc_wideview
    where
        ver_detail.tag = 'C';
