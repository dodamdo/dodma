using report.Layout as report_Layout from '../report';

namespace report;

view component_list_view as
    select
        *,
        report.name,
        report.type,
        report.trigger_patterns,
        component.function_name,
        component.api
    from report_Layout;
