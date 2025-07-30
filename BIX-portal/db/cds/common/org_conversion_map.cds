using {managed} from '@sap/cds/common';

namespace common;

/**
 * 조직 실적이관 매핑 테이블
 */
entity org_conversion_map : managed {
    key convert_std_dt   : String(8) @title: '적용시작일자';
    key origin_ccorg_cd  : String(8) @title: '기존 ERP Cost Center';
    key convert_ccorg_cd : String(8) @title: '변경 ERP Cost Center';
    key convert_tp       : String(5) @title: '변경 타입';
        ratio            : Integer   @title: '실적 비율';
        convert_end_dt   : String(8) @title: '적용종료일자';
        delete_yn        : Boolean   @title: '삭제여부';
}
