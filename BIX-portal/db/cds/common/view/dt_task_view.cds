using common.dt_task as common_dt_task from '../dt_task';

namespace common;

view dt_task_view as
    select from common_dt_task
    where
        ver_detail.tag = 'C';
