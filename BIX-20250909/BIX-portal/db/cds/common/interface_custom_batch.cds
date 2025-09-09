using {managed} from '@sap/cds/common';

namespace common;

/**
 * I/F 배치 잡 스케줄 마스터
 *
 * MASTER TABLE
 * [BIX 테이블]
 */
@cds.autoexpose: true
entity interface_custom_batch : managed {
    key batch_id    : UUID;
    key job_name    : String(50);
    key ver         : String(20);
        batch_title : String(50) @title: '인터페이스 타이틀';
        execute_yn  : Boolean;
        current_yn  : Boolean;
}
