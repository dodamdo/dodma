using common.interface_schedule as common_interface_schedule from '../interface_schedule';
using common.interface_log as common_interface_log from '../interface_log';
using common.interface_custom_batch as common_interface_custom_batch from '../interface_custom_batch';
using common.interface_manage_view as common_interface_manage_view from './interface_manage_view';
using common.version as common_version from '../version';
using common.version_sfdc as common_version_sfdc from '../version_sfdc';

namespace common;

/**
 * 인터페이스 마스터 뷰를 만들기 위한 임시 View
 */
view interface_list_view as
        select
            *,
            batch_detail  : Association to many common_interface_manage_view
                                on     batch_detail.job_name =  $self.job_name
                                and (
                                       batch_detail.ver      =  $self.ver
                                    or batch_detail.ver      is null
                                ),
            custom_detail : Association to one common_interface_custom_batch
                                on  custom_detail.ver        = $self.ver
                                and custom_detail.job_name   = $self.job_name
                                and custom_detail.current_yn = true
        from (
            select
                key job_name,
                    job_id,
                    job_info,
                    period,
                    due_date,
                    pattern,
                    description,
                    sort_order,
                    use_yn,
                    log_detail.ver,
                key log_detail.tag,
                    log_detail.year,
                    log_detail.month,
                    log_detail.success_yn,
                    log_detail.createdAt,
                    log_detail.log
            from common_interface_schedule as schedule
            where
                (
                        log_detail.ver in (
                        select ver from common_version
                        where
                            tag in (
                                'C', 'P'
                            )
                    )
                    and period         <> 'pipeline'
                )
                or (
                        log_detail.ver in (
                        select ver_sfdc from common_version_sfdc
                        where
                            tag = 'C'
                    )
                    and period         =  'pipeline'
                )

        union

            select
                key job_name,
                    job_id,
                    job_info,
                    period,
                    due_date,
                    pattern,
                    description,
                    sort_order,
                    use_yn,
                    version.ver,
                key version.tag,
                    version.year,
                    version.month,
                    null as success_yn : Boolean,
                    null as createdAt  : Timestamp,
                    null as log        : String(500)
            from common_interface_schedule as schedule
            inner join common_version as version
                on  version.tag in (
                    'C', 'P'
                )
                and period      <> 'pipeline'
            left join common_interface_log as log
                on  log.if_step    = schedule.job_name
                and log.source     = schedule.job_name
                and log.table_name = schedule.job_name
                and log.ver        = version.ver
            where
                log.ver is null

        union

            select
                key job_name,
                    job_id,
                    job_info,
                    period,
                    due_date,
                    pattern,
                    description,
                    sort_order,
                    use_yn,
                    version_sfdc.ver_sfdc as ver        : String(20),
                key version_sfdc.tag,
                    version_sfdc.year,
                    version_sfdc.month,
                    null                  as success_yn : Boolean,
                    null                  as createdAt  : Timestamp,
                    null                  as log        : String(500)
            from common_interface_schedule as schedule
            inner join common_version_sfdc as version_sfdc
                on  version_sfdc.tag in ('C')
                and period           =  'pipeline'
            left join common_interface_log as log
                on  log.if_step    = schedule.job_name
                and log.source     = schedule.job_name
                and log.table_name = schedule.job_name
                and log.ver        = version_sfdc.ver_sfdc
            where
                log.ver is null
        );
