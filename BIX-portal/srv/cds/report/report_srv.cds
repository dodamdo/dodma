namespace report;

using report from '../../../db/cds/report/report';
using report.component_list_view as report_component_list_view from '../../../db/cds/report/view/component_list_view';
// using report.component_snapshot_view as report_component_snapshot_view from '../../../db/cds/report/view/component_snapshot_view';

@impl    : 'srv/handlers/report/report_srv.js' // api 구현 코드위치
@path    : '/odata/v4/report'
@requires: 'authenticated-user'
service Report_service {

    // entity component_snapshot as projection on report.component_snapshot;

    // view report_component_snapshot_view as select from report.component_snapshot_view;

    /**
     * 스냅샷 호출 API
     */
    function create_snapshot(type : String(10), report_id : String(50), report_period : String(20)) returns String(5);

    view component_list_view as select from report_component_list_view;

    @readonly
    entity Execution        as projection on report.Execution;

    @readonly
    entity Component_Result as projection on report.Component_Result;

// view component_snapshot_view as select from report_component_snapshot_view;
}
