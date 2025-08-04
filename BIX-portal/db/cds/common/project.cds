using {managed} from '@sap/cds/common';
using common.version as common_version from '../common/version';
using pl.sfdc_contract_view as pl_sfdc_contract_view from '../pl/view/sfdc_contract_view';
using common.project_master_map as common_project_master_map from '../common/project_master_map';
using common.project_ccorg_map as common_project_ccorg_map from '../common/project_ccorg_map';
using common.customer_view as common_customer_view from '../common/view/customer_view';
using common.cls_rsn_tp_view as common_cls_rsn_tp_view from '../common/view/cls_rsn_tp_view';
using common.prj_tp_view as common_prj_tp_view from '../common/view/prj_tp_view';
using common.account_view as common_account_view from '../common/view/account_view';
using common.dt_task_view as common_dt_task_view from '../common/view/dt_task_view';
using common.org_full_level_view as common_org_full_level_view from '../common/view/org_full_level_view';
using common.account_customer_map_view as common_account_customer_map_view from '../common/view/account_customer_map_view';

namespace common;

/**
 * 프로젝트 공통 테이블
 */
entity project : managed {
    key ver                      : String(20)    @title: '버전번호'; //추후 key로 지정
        ver_detail               : Association to one common_version
                                       on ver_detail.ver = $self.ver;
    key seq                      : Integer default 0;
        // PROMIS, ERP
    key prj_no                   : String(20)    @title: '프로젝트 번호'              @description: 'PROMIS / ERP / PLATFORM';
        prj_map_detail           : Association to one common_project_master_map
                                       on prj_map_detail.prj_no = $self.prj_no;
        prj_ccorg_map_detail     : Association to one common_project_ccorg_map
                                       on          prj_ccorg_map_detail.prj_no    =  $self.prj_no
                                       and         prj_ccorg_map_detail.seq       =  $self.seq
                                       and (
                                           (
                                                   prj_ccorg_map_detail.if_source =  'PLATFORM'
                                               and prj_ccorg_map_detail.year      =  substring($self.ver,2,4)
                                           )
                                           or (
                                                   prj_ccorg_map_detail.if_source <> 'PLATFORM'
                                               or  prj_ccorg_map_detail.if_source is null
                                           )
                                       );
        prj_nm                   : String(300)   @title: '프로젝트 명'               @description: 'PROMIS / ERP / PLATFORM';
        if_source                : String(10)    @title: '인터페이스 출처';
        rodr_ccorg_cd            : String(20)    @title: '수주 조직 코드'             @description: 'PROMIS';
        rodr_org_detail          : Association to one common_org_full_level_view
                                       on rodr_org_detail.org_ccorg_cd = $self.rodr_ccorg_cd;
        sale_ccorg_cd            : String(20)    @title: '매출 조직 코드'             @description: 'PROMIS / ERP / PLATFORM';
        sale_org_detail          : Association to one common_org_full_level_view
                                       on sale_org_detail.org_ccorg_cd = $self.sale_ccorg_cd;
        cstco_cd                 : String(20)    @title: '고객사 코드'               @description: 'PROMIS / ERP / PLATFORM';
        cstco_detail             : Association to one common_customer_view
                                       on cstco_detail.code = $self.cstco_cd;
        cstco_account_map_detail : Association to one common_account_customer_map_view
                                       on (
                                              cstco_account_map_detail.cstco_cd = trim(leading '0' from $self.cstco_cd)
                                           or cstco_account_map_detail.cstco_cd = $self.cstco_cd
                                       );
        prj_prfm_str_dt          : Date          @title: '사업수행 시작일자'            @description: 'PROMIS / ERP';
        prj_prfm_end_dt          : Date          @title: '사업수행 종료일자'            @description: 'PROMIS / ERP';
        crov_div_yn              : Boolean       @title: '이월 여부'                @description: '[계산] prj_prfm_str_dt(프로젝트 시작연도)가 올해보다 클 경우 이월 TRUE';
        ovse_biz_yn              : Boolean       @title: '해외 사업 여부'             @description: 'PROMIS';
        relsco_yn                : Boolean       @title: '관계사 여부'               @description: 'PROMIS';
        prj_tp_cd                : String(20)    @title: '프로젝트 유형 코드'           @description: 'PROMIS / ERP / PLATFORM';
        prj_tp_detail            : Association to one common_prj_tp_view
                                       on prj_tp_detail.prj_tp_cd = $self.prj_tp_cd;
        itsm_div_yn              : Boolean       @title: 'ITSM 여부'              @description: '[계산] prj_no 가 2011로 시작하면 TRUE';
        // -----------------
        // PLATFORM
        cnvg_biz_yn              : Boolean       @title: '융복합 사업 여부'            @description: 'PLATFORM / SRC_TYPE = E인 경우, SRC_TYPE = P, TRUE 인 데이터가 존재할 경우 업데이트';
        quote_issue_no           : String(20)    @title: '견적발행번호'               @description: 'PLATFORM';
        quote_target_no          : String(20)    @title: '견적대상번호'               @description: 'PLATFORM';
        // -----------------
        // SFDC > View 로 전환
        cstco_nm                 : String(100)   @title: '고객사 명';
        prj_tp_nm                : String(20)    @title: '프로젝트 타입명';
        si_os_div_cd             : String(20)    @title: 'SI OS 구분 코드';
        biz_opp_no               : String(30)    @title: '사업기회번호';
        biz_opp_nm               : String(120)   @title: '사업기회명';
        deal_stage_cd            : String(20)    @title: 'Deal Stage 코드';
        deal_stage_nm            : String(30)    @title: 'Deal Stage 명';
        margin_rate              : Decimal(5, 2) @title: '목표수익율(마진율)';
        dgtr_task_cd             : String(30)    @title: 'DT 과제 코드';
        dgtr_task_nm             : String(30)    @title: 'DT 과제 명';
        dgtr_task_detail         : Association to one common_dt_task_view
                                       on dgtr_task_detail.dgtr_task_cd = $self.dgtr_task_cd;
        biz_tp_account_cd        : String(30)    @title: 'Account 구분 코드';
        biz_tp_account_nm        : String(30)    @title: 'Account 구분 명';
        biz_tp_account_detail    : Association to one common_account_view
                                       on biz_tp_account_detail.biz_tp_account_cd = $self.biz_tp_account_cd;
        cls_rsn_tp_cd            : String(30)    @title: '사업기회 종료 구분코드';
        cls_rsn_tp_nm            : String(30)    @title: '사업기회 종료 구분 명';
        cls_rsn_tp_detail        : Association to one common_cls_rsn_tp_view
                                       on cls_rsn_tp_detail.cls_rsn_tp_cd = $self.cls_rsn_tp_cd;
        // -----------------
        // PRJ_TP_CD 종속 > View 로 전환
        // COMMON_CODE_ITEM (기본값)
        // COMMON_PROJECT_BIZ_DOMAIN (커스터마이징 값이 존재할 경우 우선순위)
        bd_n1_cd                 : String(20)    @title: '비즈니스도메인 1';
        bd_n2_cd                 : String(20)    @title: '비즈니스도메인 2';
        bd_n3_cd                 : String(20)    @title: '비즈니스도메인 3';
        bd_n4_cd                 : String(20)    @title: '비즈니스도메인 4';
        bd_n5_cd                 : String(20)    @title: '비즈니스도메인 5';
        bd_n6_cd                 : String(20)    @title: '비즈니스도메인 6';
        // RESERVED 컬럼
        cnrc_dt                  : Date          @title: '[Reserved] 수주 계약 일자'  @description: 'SFDC 삭제됨';
        dt_tp                    : String(20)    @title: '[Reserved] DT TYPE'   @description: 'PLATFORM 에서는 들어옴';
        tech_nm                  : String(40)    @title: '[Reserved] 적용기술(명)'   @description: 'PLATFORM 에서는 들어옴';
        brand_nm                 : String(100)   @title: '[Reserved] 브랜드(명)'    @description: 'PLATFORM 에서는 들어옴';
        sfdc_detail              : Association to one pl_sfdc_contract_view
                                       on     sfdc_detail.weekly_yn   = false
                                       and    sfdc_detail.year        = substring(
                                           sfdc_detail.ver, 2, 4
                                       )
                                       and (
                                              sfdc_detail.prj_no      = $self.prj_no
                                           or sfdc_detail.prj_no_sfdc = $self.prj_no
                                                                                    //    or (
                                                                                    //            sfdc_detail.prj_no      <> $self.prj_no
                                                                                    //        and sfdc_detail.biz_opp_no  =  substring(
                                                                                    //            $self.prj_no, 1, 8
                                                                                    //        )
                                                                                    //    )
                                                                        )
}
