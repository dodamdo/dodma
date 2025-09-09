using common.project_view as common_project_view from '../view/project_view';
using common.project_master_cust_map as common_project_master_cust_map from '../project_master_cust_map';
using common.version as common_version from '../version';

namespace common;

view project_master_cust_map_view as
     select
              // key ver,
              //     case
              //          when map.prj_no is null
              //               then false
              //          else true
              //     end as map_yn            : Boolean, // project_master_cust_map에 있는 프로젝트일 때 true
              //     prj_year,
              //     prj_month,
              // key seq,
          key prj.ver,
          key prj.prj_year,
          key prj.prj_month,
          key prj.tag,
          key prj.seq,
          key prj.prj_no,
          key prj.if_source,
          key map.platform_cstco_cd,
          key map.platform_biz_opp_no,
          key map.platform_quote_issue_no,
          key map.platform_quote_target_no,

              ifnull(
                   map.prj_nm, prj.prj_nm
              ) as prj_nm            : String(300),

              ifnull(
                   map.rodr_ccorg_cd, prj.rodr_ccorg_cd
              ) as rodr_ccorg_cd     : String(20),

              @Common.Editable: true
              ifnull(
                   map.sale_ccorg_cd, prj.sale_ccorg_cd
              ) as sale_ccorg_cd     : String(20),

              @Common.Editable: true
              ifnull(
                   map.cstco_cd, prj.cstco_cd
              ) as cstco_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.cstco_nm, prj.cstco_nm
              ) as cstco_nm          : String(100),

              @Common.Editable: true
              ifnull(
                   map.prj_prfm_str_dt, prj.prj_prfm_str_dt
              ) as prj_prfm_str_dt   : Date,

              @Common.Editable: true
              ifnull(
                   map.prj_prfm_end_dt, prj.prj_prfm_end_dt
              ) as prj_prfm_end_dt   : Date,

              crov_div_yn,

              @Common.Editable: true
              ifnull(
                   map.ovse_biz_yn, prj.ovse_biz_yn
              ) as ovse_biz_yn       : Boolean,

              @Common.Editable: true
              ifnull(
                   map.relsco_yn, prj.relsco_yn
              ) as relsco_yn         : Boolean,

              @Common.Editable: true
              ifnull(
                   map.prj_tp_cd, prj.prj_tp_cd
              ) as prj_tp_cd         : String(20),

              @Common.Editable: true
              ifnull(
                   map.prj_tp_nm, prj.prj_tp_nm
              ) as prj_tp_nm         : String(20),

              @Common.Editable: true
              ifnull(
                   map.itsm_div_yn, prj.itsm_div_yn
              ) as itsm_div_yn       : Boolean,

              @Common.Editable: true
              ifnull(
                   map.cnvg_biz_yn, prj.cnvg_biz_yn
              ) as cnvg_biz_yn       : Boolean,

              @Common.Editable: true
              ifnull(
                   map.quote_issue_no, prj.quote_issue_no
              ) as quote_issue_no    : String(20),

              @Common.Editable: true
              ifnull(
                   map.quote_target_no, prj.quote_target_no
              ) as quote_target_no   : String(20),

              @Common.Editable: true
              ifnull(
                   map.si_os_div_cd, prj.si_os_div_cd
              ) as si_os_div_cd      : String(20),

              @Common.Editable: true
              ifnull(
                   map.biz_opp_no, prj.biz_opp_no
              ) as biz_opp_no        : String(30),

              @Common.Editable: true
              ifnull(
                   map.biz_opp_nm, prj.biz_opp_nm
              ) as biz_opp_nm        : String(120),

              @Common.Editable: true
              ifnull(
                   map.deal_stage_cd, prj.deal_stage_cd
              ) as deal_stage_cd     : String(20),

              sales_ratio,

              @Common.Editable: true
              ifnull(
                   map.margin_rate, prj.margin_rate
              ) as margin_rate       : Decimal(5, 2),

              @Common.Editable: true
              ifnull(
                   map.dgtr_task_cd, prj.dgtr_task_cd
              ) as dgtr_task_cd      : String(30),

              @Common.Editable: true
              ifnull(
                   map.dgtr_task_nm, prj.dgtr_task_nm
              ) as dgtr_task_nm      : String(30),

              @Common.Editable: true
              ifnull(
                   map.biz_tp_account_cd, prj.biz_tp_account_cd
              ) as biz_tp_account_cd : String(30),

              @Common.Editable: true
              ifnull(
                   map.biz_tp_account_nm, prj.biz_tp_account_nm
              ) as biz_tp_account_nm : String(30),

              @Common.Editable: true
              ifnull(
                   map.cls_rsn_tp_cd, prj.cls_rsn_tp_cd
              ) as cls_rsn_tp_cd     : String(30),

              @Common.Editable: true
              ifnull(
                   map.cls_rsn_tp_nm, prj.cls_rsn_tp_nm
              ) as cls_rsn_tp_nm     : String(30),

              @Common.Editable: true
              ifnull(
                   map.bd_n1_cd, prj.bd_n1_cd
              ) as bd_n1_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.bd_n2_cd, prj.bd_n2_cd
              ) as bd_n2_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.bd_n3_cd, prj.bd_n3_cd
              ) as bd_n3_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.bd_n4_cd, prj.bd_n4_cd
              ) as bd_n4_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.bd_n5_cd, prj.bd_n5_cd
              ) as bd_n5_cd          : String(20),

              @Common.Editable: true
              ifnull(
                   map.bd_n6_cd, prj.bd_n6_cd
              ) as bd_n6_cd          : String(20),

              deal_stage_chg_dt,

              biz_opp_no_sfdc,

              expected_contract_date,

              @Common.Editable: true
              ifnull(
                   map.cnrc_dt, prj.cnrc_dt
              ) as cnrc_dt           : Date,

              @Common.Editable: true
              ifnull(
                   map.dt_tp, prj.dt_tp
              ) as dt_tp             : String(20),

              @Common.Editable: true
              ifnull(
                   map.tech_nm, prj.tech_nm
              ) as tech_nm           : String(20),

              @Common.Editable: true
              ifnull(
                   map.brand_nm, prj.brand_nm
              ) as brand_nm          : String(100),
              exclude_actual_yn,
              exclude_forecast_yn,
              //     platform_cstco_cd,
              //     platform_biz_opp_no,
              //     platform_quote_issue_no,
              //     platform_quote_target_no,
              is_delivery,
              is_total_cc,
              org_tp,
              org_level,
              org_id,
              org_ccorg_cd,
              org_order,
              org_parent,
              org_name,
              lv1_id,
              lv1_name,
              lv1_ccorg_cd,
              lv2_id,
              lv2_name,
              lv2_ccorg_cd,
              lv3_id,
              lv3_name,
              lv3_ccorg_cd,
              div_id,
              div_name,
              div_ccorg_cd,
              hdqt_id,
              hdqt_name,
              hdqt_ccorg_cd,
              team_id,
              team_name,
              team_ccorg_cd,
              rodr_is_delivery,
              rodr_is_total_cc,
              rodr_org_tp,
              rodr_org_level,
              rodr_org_id,
              rodr_org_ccorg_cd,
              rodr_org_order,
              rodr_org_parent,
              rodr_org_name,
              rodr_lv1_id,
              rodr_lv1_name,
              rodr_lv1_ccorg_cd,
              rodr_lv2_id,
              rodr_lv2_name,
              rodr_lv2_ccorg_cd,
              rodr_lv3_id,
              rodr_lv3_name,
              rodr_lv3_ccorg_cd,
              rodr_div_id,
              rodr_div_name,
              rodr_div_ccorg_cd,
              rodr_hdqt_id,
              rodr_hdqt_name,
              rodr_hdqt_ccorg_cd,
              rodr_team_id,
              rodr_team_name,
              rodr_team_ccorg_cd
     from common_project_master_cust_map as map
     left join common_project_view as prj
          on                prj.prj_no                   =  map.prj_no
          and (
               (
                            prj.if_source                =  'PLATFORM'
                    and (
                            map.platform_biz_opp_no      =  prj.biz_opp_no
                         or prj.biz_opp_no               is null
                    )
                    and (
                            map.platform_cstco_cd        =  prj.cstco_cd
                         or prj.cstco_cd                 is null
                    )
                    and (
                            map.platform_quote_issue_no  =  prj.quote_issue_no
                         or prj.quote_issue_no           is null
                    )
                    and (
                            map.platform_quote_target_no =  prj.quote_target_no
                         or prj.quote_target_no          is null
                    )
               )
               or (
                            prj.if_source                <> 'PLATFORM'
                    and     prj.if_source                =  map.if_source
               )
          )
          and               prj.if_source                =  map.if_source
     inner join common_version as ver
          on  ver.ver = prj.ver
          and ver.tag = 'C';
