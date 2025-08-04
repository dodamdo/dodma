using {managed} from '@sap/cds/common';
using common.org_full_level_view as common_org_full_level_view from './view/org_full_level_view';

namespace common;

/**
 * 조직 실적이관 매핑 테이블
 */

@cds.autoexpose: true
entity org_conversion : managed {
    key convert_std_dt     : String(8)                           @title: '적용시작일자';
    key origin_ccorg_cd    : String(8)                           @title: '기존 ERP Cost Center';
    key convert_ccorg_cd   : String(8)                           @title: '변경 ERP Cost Center';
        convert_org_detail : Association to one common_org_full_level_view
                                 on convert_org_detail.org_ccorg_cd = $self.convert_ccorg_cd;
    key convert_tp         : String(10) enum {
            ![all];
            labor;
            exp;
            invest;
        };
        origin_org_name    : String(100);
        convert_org_name   : String(100);
        ratio              : Decimal(5, 2)                       @title: '실적 비율';
        convert_end_dt     : String(8) default 99999999 not null @title: '적용종료일자';
        memo               : String(500);
        delete_yn          : Boolean default false not null      @title: '삭제여부';
}
