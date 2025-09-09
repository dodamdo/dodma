using sc.pl_wideview as sc_pl_wideview from '../pl_wideview';

namespace sc;

view pl_wideview_view as
    select from sc_pl_wideview
    where
        ver_detail.tag in (
            'C', 'Y', 'P'
        );
