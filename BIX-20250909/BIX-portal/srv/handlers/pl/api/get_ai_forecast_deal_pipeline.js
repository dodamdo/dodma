const check_user_auth = require('../../function/check_user_auth');
const check_ver_by_date = require('../../function/check_ver_by_date');

module.exports = (srv) => {
  srv.on('get_ai_forecast_deal_pipeline', async (req) => {
    try{
      /**
       * 핸들러 초기에 권한체크
       */
      await check_ver_by_date(req);
            await check_user_auth(req);

      // function 호출 리턴 객체
      const aRes = [];

      // cds 모듈을 통한 DB 커넥트
      const db = await cds.connect.to('db');

      /**
       * pl.pipeline_view [매출 장판지]
       * [부문/본부/팀 + 연월,금액] 팀,본부 단위의 프로젝트 실적비용 집계 뷰
       */
      const pl_view = db.entities('pl').pipeline_view;
      /**
       * common.org_full_level_view [조직정보]
       * 조직구조 테이블
       */
      const org_full_level = db.entities('common').org_full_level_view;
      /**
       * common.code_header [code 정보]
       */
      const code = db.entities('common').code_header;

      // function 입력 파라미터
      const { year, month, org_id, org_tp, version_month } = req.data;
      let date_where = { 'year' : year, 'month' : version_month};
      if(month === '12'){
          date_where = {'year' : year, 'month' : { '>=' : month }};
      }
      
      // 검색 월 첫째날, 마지막날 (현재 로직에서는 사용 안 함)
      let s_first_day = new Date(year, month, 1).getDate().toString().padStart(2, '0'),
          s_last_day  = new Date(year, month, 0).getDate().toString().padStart(2, '0');
      let s_first_date = `${year}-${month}-${s_first_day}`;
      let s_last_date  = `${year}-${month}-${s_last_day}`;

      /**
       * org_id 파라미터값으로 조직정보 조회
       */
      let orgInfo = await SELECT.one.from(org_full_level).columns(['org_level', 'org_ccorg_cd','org_name']).where({'org_id': org_id, 'org_tag' : req.data?.tag});

      if (!orgInfo) return '조직 조회 실패';
      
      let org_level = orgInfo.org_level;
      let org_col_nm = org_level + '_id';

      // 미확보 Deal Stage Code
      let a_not_secured_data = ['Lead', 'Identified', 'Validated', 'Qualified', 'Negotiated'];

      /**
       * 조회용 컬럼 : deal_stage_cd, 입력받은 월 이후 수주/매출/건수
       * 조건 : year, weekly_yn, deal_stage_cd
       * (deal_stage_chg_dt BETWEEN 조건은 사용하지 않음)
      */
      let pl_col_list = ['deal_stage_cd'];
      const i_month = Number(month);
      let i_index = i_month === 12 ? 12 : i_month + 1;

      if (i_month !== 12) {
        let a_sale_col = [];
        let a_rodr_col = [];
        for (let i = 12; i >= i_index; i--) {
          a_sale_col.push(`sale_m${i}_amt`);
          a_rodr_col.push(`rodr_m${i}_amt`);
        }

        pl_col_list.push(`sum(${a_sale_col.join(' + ')})/100000000 as sale_amt_sum`);
        pl_col_list.push(`sum(${a_rodr_col.join(' + ')})/100000000 as rodr_amt_sum`);
        pl_col_list.push(`count(${a_rodr_col.join(' + ')}) as total_rodr_cnt`);
      }

      let pl_groupBy = ['deal_stage_cd'];

      // 기본 where (연도/주간제외/스테이지)
      let pl_where_conditions = {
        weekly_yn: false,
        'deal_stage_cd': { in: a_not_secured_data }, 
        and:{...date_where}
      };

      // 검색 조직이 1레벨이 아닐 경우 조직정보 조건에 추가
      let pl_where = (org_col_nm === 'lv1_id')
        ? pl_where_conditions
        : { ...pl_where_conditions, [org_col_nm]: org_id };

      // --- 1번 방식: org_tp 파라미터를 적용한 서브쿼리 추가 ---
      const sOrgTp = org_tp;
      const orgCcorgFilter = SELECT
        .from(org_full_level)
        .columns('org_ccorg_cd')
        .where({ org_tp: sOrgTp, 'org_tag' : req.data?.tag }); // org_tp 파라미터 적용
      // -------------------------------------------------------

      // 데이터 병렬로 호출
      const [pl_data, code_data] = await Promise.all([
        // div_ccorg_cd IN (SELECT org_ccorg_cd FROM org_full_level WHERE org_tp = :org_tp)
        SELECT.from(pl_view)
          .columns(pl_col_list)
          .where(pl_where)
          .where({ div_ccorg_cd: { in: orgCcorgFilter } }) // 1번 방식 적용
          .groupBy(...pl_groupBy),
        SELECT.from(code)
          .where({ category: "deal_stage_code" })
          .columns(header => { header.items(item => { item.value, item.sort_order }) }),
      ]);

      // Deal Stage item 데이터
      const a_code = code_data[0].items;

      let o_result = {};

      // 조직의 미확보 deal stage cd별 데이터 셋팅
      a_not_secured_data.forEach(stage => {
        let s_data_column = stage.toLowerCase().replace('-', '_').replace(' ', '_') + '_data';
        let o_code = a_code.find(cd => cd.value === stage);
        let o_pl = pl_data.find(pl => pl.deal_stage_cd === stage);

        if (!o_result[s_data_column]) {
          o_result[s_data_column] = {
            deal_stage_cd: stage,
            sort_order: o_code?.sort_order ?? null,
            rodr_amt_sum: o_pl?.rodr_amt_sum ?? 0,
            sale_amt_sum: o_pl?.sale_amt_sum ?? 0,
            total_rodr_cnt: o_pl?.total_rodr_cnt ?? 0
          };
        }
      });

      let a_result = Object.values(o_result);
      aRes.push(...a_result);

      // sort_order기준 오름차순으로 정렬
      let aSortFields = [{ field: "sort_order", order: "asc" }];
      aRes.sort((oItem1, oItem2) => {
        for (const { field, order } of aSortFields) {
          if (oItem1[field] === null && oItem2[field] !== null) return -1;
          if (oItem1[field] !== null && oItem2[field] === null) return 1;
          if (oItem1[field] === null && oItem2[field] === null) continue;

          let iResult = 0;
          if (typeof oItem1[field] === "string") iResult = oItem1[field].localeCompare(oItem2[field]);
          else if (typeof oItem1[field] === "number") iResult = oItem1[field] - oItem2[field];

          if (iResult !== 0) return (order === "asc") ? iResult : -iResult;
        }
        return 0;
      });

      return aRes;
    } catch(error) {
      console.error(error);
      return {code:error.code, message:error.message, isError: true};
    }
  });
};
