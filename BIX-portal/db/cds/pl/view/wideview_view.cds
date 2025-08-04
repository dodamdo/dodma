using pl.wideview as pl_wideview from '../wideview';
// using common.version as common_version from '../../common/version';
// using common.project as common_project from '../../common/project';

namespace pl;

view wideview_view as
    select from (
        select from (
            select
                prj_detail.ver,
                pl.ver as pl_ver           : String(20),
                ver_detail.tag,
                year,
                month,
                case
                    when src_type       =                 'E'
                         and count( * ) over(partition by prj_no, year) > 1
                         then true
                    else false
                end    as erp_exclude_flag : Boolean  @title: 'E/P 중복제거'  @description: '융복합여부 상관없이 src_type = E 와 P 가 동시에 존재하는 데이터는 E 실적을 제거하기 위한 플레그',
                src_type,
                prj_detail.seq,
                prj_detail.prj_no,
                prj_detail.prj_nm,
                prj_detail.if_source,
                prj_detail.rodr_ccorg_cd,
                prj_detail.sale_ccorg_cd,
                prj_detail.cstco_cd,
                prj_detail.cstco_nm,
                prj_detail.prj_prfm_str_dt,
                prj_detail.prj_prfm_end_dt,
                prj_detail.crov_div_yn,
                prj_detail.ovse_biz_yn,
                prj_detail.relsco_yn,
                prj_detail.prj_tp_cd,
                prj_detail.prj_tp_nm,
                prj_detail.itsm_div_yn,
                prj_detail.cnvg_biz_yn,
                prj_detail.quote_issue_no,
                prj_detail.quote_target_no,
                prj_detail.si_os_div_cd,
                prj_detail.biz_opp_no,
                prj_detail.biz_opp_nm,
                prj_detail.deal_stage_cd,
                prj_detail.margin_rate,
                prj_detail.dgtr_task_cd,
                prj_detail.dgtr_task_nm,
                prj_detail.biz_tp_account_cd,
                prj_detail.biz_tp_account_nm,
                prj_detail.cls_rsn_tp_cd,
                prj_detail.cls_rsn_tp_nm,
                prj_detail.bd_n1_cd,
                prj_detail.bd_n2_cd,
                prj_detail.bd_n3_cd,
                prj_detail.bd_n4_cd,
                prj_detail.bd_n5_cd,
                prj_detail.bd_n6_cd,
                prj_detail.deal_stage_chg_dt,
                prj_detail.biz_opp_no_sfdc,
                prj_detail.expected_contract_date,
                prj_detail.cnrc_dt,
                prj_detail.dt_tp,
                prj_detail.tech_nm,
                prj_detail.brand_nm,
                prj_detail.is_delivery,
                prj_detail.is_total_cc,
                prj_detail.org_tp,
                prj_detail.org_level,
                prj_detail.org_id,
                prj_detail.org_ccorg_cd,
                prj_detail.org_order,
                prj_detail.org_parent,
                prj_detail.org_name,
                prj_detail.lv1_id,
                prj_detail.lv1_name,
                prj_detail.lv1_ccorg_cd,
                prj_detail.lv2_id,
                prj_detail.lv2_name,
                prj_detail.lv2_ccorg_cd,
                prj_detail.lv3_id,
                prj_detail.lv3_name,
                prj_detail.lv3_ccorg_cd,
                prj_detail.div_id,
                prj_detail.div_name,
                prj_detail.div_ccorg_cd,
                prj_detail.hdqt_id,
                prj_detail.hdqt_name,
                prj_detail.hdqt_ccorg_cd,
                prj_detail.team_id,
                prj_detail.team_name,
                prj_detail.team_ccorg_cd,
                prj_detail.rodr_is_delivery,
                prj_detail.rodr_is_total_cc,
                prj_detail.rodr_org_tp,
                prj_detail.rodr_org_level,
                prj_detail.rodr_org_id,
                prj_detail.rodr_org_ccorg_cd,
                prj_detail.rodr_org_order,
                prj_detail.rodr_org_parent,
                prj_detail.rodr_org_name,
                prj_detail.rodr_lv1_id,
                prj_detail.rodr_lv1_name,
                prj_detail.rodr_lv1_ccorg_cd,
                prj_detail.rodr_lv2_id,
                prj_detail.rodr_lv2_name,
                prj_detail.rodr_lv2_ccorg_cd,
                prj_detail.rodr_lv3_id,
                prj_detail.rodr_lv3_name,
                prj_detail.rodr_lv3_ccorg_cd,
                prj_detail.rodr_div_id,
                prj_detail.rodr_div_name,
                prj_detail.rodr_div_ccorg_cd,
                prj_detail.rodr_hdqt_id,
                prj_detail.rodr_hdqt_name,
                prj_detail.rodr_hdqt_ccorg_cd,
                prj_detail.rodr_team_id,
                prj_detail.rodr_team_name,
                prj_detail.rodr_team_ccorg_cd,
                ifnull(
                    prj_detail.account_target_sale_detail.target_val, 0
                )                      as account_target_sale_amt    : Decimal(18, 2) @title: 'Account 별 목표 매출',
                ifnull(
                    prj_detail.account_target_margin_detail.target_val, 0
                )                      as account_target_margin_rate : Decimal(18, 2) @title: 'Account 별 목표 마진율',
                ifnull(
                    prj_detail.dt_target_sale_detail.target_val, 0
                )                      as dt_target_sale_amt         : Decimal(18, 2) @title: 'DT과제 별 목표 매출',
                ifnull(
                    prj_detail.dt_target_margin_detail.target_val, 0
                )                      as dt_target_margin_rate      : Decimal(18, 2) @title: 'DT과제 별 목표 마진율',
                sale_year_amt,
                prj_prfm_year_amt,
                margin_year_amt,
                sale_actual_year_amt,
                sale_forecast_year_amt,
                prj_prfm_actual_year_amt,
                prj_prfm_forecast_year_amt,
                margin_actual_year_amt,
                margin_forecast_year_amt,
                case
                    when src_type       =                 'D'
                         then sale_forecast_year_amt
                    else 0
                end    as sfdc_sale_year_amt,
                case
                    when src_type       =                 'D'
                         then margin_forecast_year_amt
                    else 0
                end    as sfdc_margin_year_amt,
                // rodr_m1_amt,
                // rodr_m2_amt,
                // rodr_m3_amt,
                // rodr_m4_amt,
                // rodr_m5_amt,
                // rodr_m6_amt,
                // rodr_m7_amt,
                // rodr_m8_amt,
                // rodr_m9_amt,
                // rodr_m10_amt,
                // rodr_m11_amt,
                // rodr_m12_amt,
                sale_m1_amt,
                sale_m2_amt,
                sale_m3_amt,
                sale_m4_amt,
                sale_m5_amt,
                sale_m6_amt,
                sale_m7_amt,
                sale_m8_amt,
                sale_m9_amt,
                sale_m10_amt,
                sale_m11_amt,
                sale_m12_amt,
                prj_prfm_m1_amt,
                prj_prfm_m2_amt,
                prj_prfm_m3_amt,
                prj_prfm_m4_amt,
                prj_prfm_m5_amt,
                prj_prfm_m6_amt,
                prj_prfm_m7_amt,
                prj_prfm_m8_amt,
                prj_prfm_m9_amt,
                prj_prfm_m10_amt,
                prj_prfm_m11_amt,
                prj_prfm_m12_amt,
                margin_m1_amt,
                margin_m2_amt,
                margin_m3_amt,
                margin_m4_amt,
                margin_m5_amt,
                margin_m6_amt,
                margin_m7_amt,
                margin_m8_amt,
                margin_m9_amt,
                margin_m10_amt,
                margin_m11_amt,
                margin_m12_amt
            from pl_wideview as pl
            where
                pl.ver_detail.tag in (
                    'C', 'Y'
                )
        )
        where
            (
                    src_type         =  'E'
                and erp_exclude_flag =  false
            )
            or      src_type         <> 'E'
    );
