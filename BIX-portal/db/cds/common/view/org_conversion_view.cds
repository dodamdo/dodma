using common.org_conversion as common_org_conversion from '../org_conversion';
using common.version as common_version from '../version';
using common.org as common_org from '../org';

using sga.expense_convertion_target_view as sga_expense_convertion_target_view from '../../sga/view/expense_convertion_target_view';
using sga.investment_convertion_target_view as sga_investment_convertion_target_view from '../../sga/view/investment_convertion_target_view';
using rsp.org_total_labor_convertion_target_view as rsp_org_total_labor_convertion_target_view from '../../rsp/view/org_total_labor_convertion_target_view';
using rsp.org_b_labor_convertion_target_view as rsp_org_b_labor_convertion_target_view from '../../rsp/view/org_b_labor_convertion_target_view';

namespace common;

view org_conversion_list_view as
    select from (
        select distinct
            ver_detail.year,
            ver_detail.month,
            ver_detail.ver
        from common_org
        where
                Convert_org.id is null
            // and ver_detail.tag <> 'C'
            and ver_detail.ver <= (
                select ver from common_version
                where
                    tag = 'C'
                limit 1
            )
    ) {
        key ver,
            year,
            month
    }

view org_conversion_count_view as
    select
        (
            select count( * ) from sga_expense_convertion_target_view
        ) as exp_count,
        (
            select count( * ) from sga_investment_convertion_target_view
        ) as invest_count,
        (
            select count( * ) from rsp_org_total_labor_convertion_target_view
        ) as org_total_count,
        (
            select count( * ) from rsp_org_b_labor_convertion_target_view
        ) as org_bill_count
    from common_version
    where
        tag in (
            'C'
        );

view org_conversion_table_view as
    select from (
        select
            org_conversion.*,
            case
                when org_conversion.labor   = org_conversion.exp
                     and org_conversion.exp = org_conversion.invest
                     then true
                else false
            end  as select_all,
            true as initial
        from (
            select
                org_conversion.origin_ccorg_cd,
                org_conversion.origin_org_name,
                org_conversion.convert_ccorg_cd,
                org_conversion.convert_org_name,
                org_conversion.convert_std_dt,
                org_conversion.convert_end_dt,
                org_conversion.memo,
                org_conversion.delete_yn,
                org_conversion.createdAt,
                org_conversion.createdBy,
                org_conversion.modifiedAt,
                org_conversion.modifiedBy,
                ifnull(
                    (
                        select ratio from common_org_conversion
                        where
                                convert_std_dt   = org_conversion.convert_std_dt
                            and origin_ccorg_cd  = org_conversion.origin_ccorg_cd
                            and convert_ccorg_cd = org_conversion.convert_ccorg_cd
                            and convert_tp       = 'all'
                    ), 0
                ) as ![all],
                ifnull(
                    (
                        select ratio from common_org_conversion
                        where
                                convert_std_dt   = org_conversion.convert_std_dt
                            and origin_ccorg_cd  = org_conversion.origin_ccorg_cd
                            and convert_ccorg_cd = org_conversion.convert_ccorg_cd
                            and convert_tp       = 'labor'
                    ), 0
                ) as labor,
                ifnull(
                    (
                        select ratio from common_org_conversion
                        where
                                convert_std_dt   = org_conversion.convert_std_dt
                            and origin_ccorg_cd  = org_conversion.origin_ccorg_cd
                            and convert_ccorg_cd = org_conversion.convert_ccorg_cd
                            and convert_tp       = 'exp'
                    ), 0
                ) as exp,
                ifnull(
                    (
                        select ratio from common_org_conversion
                        where
                                convert_std_dt   = org_conversion.convert_std_dt
                            and origin_ccorg_cd  = org_conversion.origin_ccorg_cd
                            and convert_ccorg_cd = org_conversion.convert_ccorg_cd
                            and convert_tp       = 'invest'
                    ), 0
                ) as invest
            from common_org_conversion as org_conversion
            where
                delete_yn = false
            group by
                org_conversion.origin_ccorg_cd,
                org_conversion.origin_org_name,
                org_conversion.convert_ccorg_cd,
                org_conversion.convert_org_name,
                org_conversion.convert_std_dt,
                org_conversion.convert_end_dt,
                org_conversion.memo,
                org_conversion.delete_yn,
                org_conversion.createdAt,
                org_conversion.createdBy,
                org_conversion.modifiedAt,
                org_conversion.modifiedBy
        ) as org_conversion
    ) {
        key origin_ccorg_cd,
            origin_org_name,
        key convert_ccorg_cd,
            convert_org_name,
        key convert_std_dt,
            convert_end_dt,
            memo,
            delete_yn,
            select_all : Boolean,
            ![all]     : Decimal(5, 2),
            labor      : Decimal(5, 2),
            exp        : Decimal(5, 2),
            invest     : Decimal(5, 2),
            initial    : Boolean,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy
    }


view org_conversion_view as
    select from (
        select
            *,
            sum(labor_ratio) over(partition by origin_ccorg_cd order by origin_ccorg_cd)  as labor_ratio_sum  : Decimal(5, 2),
            sum(exp_ratio) over(partition by origin_ccorg_cd order by origin_ccorg_cd)    as exp_ratio_sum    : Decimal(5, 2),
            sum(invest_ratio) over(partition by origin_ccorg_cd order by origin_ccorg_cd) as invest_ratio_sum : Decimal(5, 2)
        from org_conversion_edit_view
        where
            active_yn = true
    )
    where
        (
               labor_ratio_sum  = 0
            or labor_ratio_sum  = 1
        )
        and (
               exp_ratio_sum    = 0
            or exp_ratio_sum    = 1
        )
        and (
               invest_ratio_sum = 0
            or invest_ratio_sum = 1
        );


view org_conversion_edit_view as
    select
        modifiedAt,
        modifiedBy,
        convert_std_dt,
        convert_end_dt,
        origin_ccorg_cd,
        origin_org_name,
        convert_ccorg_cd,
        convert_org_name,
        convert_tp,
        ratio,
        memo,
        convert_org_detail.*,
        case
            when convert_tp in (
                     'all', 'labor'
                 )
                 then ratio
            else 0
        end as labor_ratio  : Decimal(5, 2),
        case
            when convert_tp in (
                     'all', 'exp'
                 )
                 then ratio
            else 0
        end as exp_ratio    : Decimal(5, 2),
        case
            when convert_tp in (
                     'all', 'invest'
                 )
                 then ratio
            else 0
        end as invest_ratio : Decimal(5, 2),
        case
            when max(case
                         when convert_std_dt <= to_varchar(
                                  current_date, 'YYYYMMDD'
                              )
                              then convert_std_dt
                     end) over(partition by origin_ccorg_cd, convert_tp order by origin_ccorg_cd, convert_tp) = convert_std_dt
                 and convert_end_dt >= to_varchar(
                     current_date, 'YYYYMMDD'
                 )
                 and delete_yn = false
                 then true
            else false
        end as active_yn    : Boolean
    from common_org_conversion
    where
        delete_yn = false;
