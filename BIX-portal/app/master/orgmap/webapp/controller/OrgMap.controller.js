sap.ui.define([
  "sap/ui/core/mvc/Controller",
  "sap/ui/model/json/JSONModel",
  "sap/m/MessageToast",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/m/MessageBox",
  "bix/common/library/control/Modules",
  "bix/common/library/customDialog/OrgSingleSelect",
  "sap/ui/core/format/NumberFormat",
  "sap/ui/core/library",
], (Controller, JSONModel, MessageToast, Filter, FilterOperator, MessageBox, Modules, OrgSingleSelect, NumberFormat,coreLib) => {
  "use strict";

  /**
   * @typedef {sap.ui.base.Event} Event
   * @typedef {sap.m.Input} Input
   * @typedef {sap.ui.model.json.JSONModel} JSONModel
   * @typedef {sap.ui.model.odata.v4.Context} V4Context
   * @typedef {sap.ui.model.odata.v4.ODataListBinding} ODataListBinding
   */
  return Controller.extend("bix.master.account.controller.OrgMap", {
    /**
     * 조직 선택 Dialog
     */
    _orgSelectDialog: undefined,

    /**
     * 초기 실행 메소드
     */
    onInit: function () {
      const myRoute = this.getOwnerComponent().getRouter().getRoute("OrgMap");
      myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
    },

    /**
     * 프로젝트 목록 페이지 라우팅 시 실행 코드
     */
    onMyRoutePatternMatched: async function (oEvent) {
      //초기 모델 설정  
      await this._setModel();   
      
      // 데이터 호출
      this._dataSetting();
    },

    onBeforeRendering: function () {
      this.getView().setBusy(true);
    },

    onAfterRendering: function () {
      this.getView().setBusy(false);
      this.getView().$().on("click", "input", function(oEvent){
          if($(oEvent.target).attr("id").includes("Input")){
            let value = oEvent.target.value;
  
            if(Number(value) === 0){
                oEvent.target.value = "";
            }
          }
      })
      
      this.getView().$().on("focusout", "input", function(oEvent){
        if($(oEvent.target).attr("id").includes("Input")){
          let value = oEvent.target.value;

          if(value === '' || Number(value) ===0){
            oEvent.target.value = "0.00";
          }
          if(value.endsWith('.')){
            oEvent.target.value = value.split('.')[0]
          }
        }
      })
    },

    /**
     * 초기 모델 셋팅 검색창 모델, 테이블 혹은 버튼 및 설정 관련 
     */
    _setModel: async function () {
      // 버전 데이터 모델
      const oModel = this.getOwnerComponent().getModel();
      const oVerBinding = oModel.bindList(`/org_conversion_list_view`, null, null, null, {
        $select: "ver",
        $orderby: "ver desc"
      });
      const oVerContexts = await oVerBinding.requestContexts();
      let oVerData = oVerContexts.map(oContext => oContext.getObject());
      this.getView().setModel(new JSONModel(oVerData), "verModel");

      // 버전 데이터의 개수가 1보다 많을 때 visible true로 설정
      this.byId("verBox").setVisible(oVerData.length > 1);

      // 검색 초기모델
      this.getView().setModel(new JSONModel({ ver: oVerData[0].ver }), "searchModel"); 

      this.getView().setModel(new JSONModel({
        edit: false,// true: 수정, false: 조회       
        hasUpdatingChanges: false, // update 항목 있을때 true
        hasCreateChanges: false, // create 항목 있을때 true -> 데이터 없을때 생성 관련
      }), "uiModel");

      // 개편 조직 모델
      const oBinding = oModel.bindContext(`/org_full_level`, null, {
        $select: "org_ccorg_cd,org_name"
      });
      const oRequest = await oBinding.requestObject();
      this.getView().setModel(new JSONModel(oRequest.value), "convertOrgModel");
    },

    /**
     * 데이터 setting
     * aFlatData 형식으로 받음
     * _treeSetting 통해서 hierachy 구조 생성
     */
    _dataSetting: async function () {
      let oTable = this.byId("treeTable");
      oTable.setBusy(true);  // 로딩 시작 setBusy

      // 트리테이블 바인딩     
      await this._search();

      oTable.setBusy(false); // 데이터 로딩 종료
    },

    /**
     * 검색 버튼 클릭시 메서드 - 분기처리 및 데이터 바인딩 기능, 검색 완료 messageToast
     * this._search() - 검색 데이터로 목적 데이터 필터링 해서 tree 구조 생성
     * 수정 사항의 존재 유무로 분기처리
     */
    onSearch: async function (isFlag) {
      let oUiModel = this.getView().getModel("uiModel").getData() //분기처리를 위해 모델 가져옴
      let bFlag = !oUiModel.hasUpdatingChanges && !oUiModel.hasCreateChanges; // 변경되거나 추가된 내용이 있는지 없는지에 따라 분기 설정    
      let isInitial = this.getOwnerComponent().getModel("orgModel");

      if (bFlag) {
        await this._search(); // 검색용 내부 메서드(검색조건, 데이터 요청을 통해서 tree 구조 데이터 생성)
      } else { //수정사항이 존재할경우 검색 클릭시 메시지 박스 출현
        let bConfirm = await Modules.messageBoxConfirm('warning', '작성된 내용은 저장되지 않습니다. 검색하시겠습니까?', '검색 확인');
        if (!bConfirm) return;

        await this._search(); // 검색용 내부 메서드(검색조건, 데이터 요청을 통해서 tree 구조 데이터 생성)
      }
      if (isFlag !== "notSearch") {
        MessageToast.show("검색이 완료되었습니다.");
        const oTable= this.byId("updatedOrgTable");
        oTable.unbindRows();

      }
    },

    /**
     * 검색 메서드 searchModel의 데이터와 서버에 데이터 요청해서 필터링을 통해 treeData 생성
     */
    _search: async function () {
      this.byId("treeTable").setBusy(true);

      let oSearchData = this.getView().getModel("searchModel").getData() // 검색 칸 데이터 모아놓은 모델
      let aFilterDataTarget = await this._getData("/org_compare_view").catch((oErr) => {
        Modules.displayStatusForError(this.byId("treeTable").setBusy(true), oErr, this.byId("treeTable"));
      });

      // 속성타입 org_tp eq 조건으로 검색
      if (oSearchData.org_tp) {
        aFilterDataTarget = aFilterDataTarget.filter(sItem => oSearchData.org_tp.includes(sItem.org_tp))
        // 배열의 데이터를 포함하고 있는 객체들을 필터
      }

      // 조직명 name 포함 조건으로 검색 
      if (oSearchData.name) {
        aFilterDataTarget = aFilterDataTarget.filter(sItem => sItem.name.toLowerCase().includes(oSearchData.name.toLowerCase()))
      }

      // 조직코드 id eq 조건으로 검색
      if (oSearchData.id) {
        aFilterDataTarget = aFilterDataTarget.filter(sItem => sItem.id.toLowerCase() === oSearchData.id.toLowerCase())
      }

      // 코스트센터코드 ccorg_cd 포함 조건으로 검색
      if (oSearchData.ccorg_cd) {
        aFilterDataTarget = aFilterDataTarget.filter(sItem => sItem.ccorg_cd.toLowerCase().includes(oSearchData.ccorg_cd.toLowerCase()))
      }

      // 버전 ver eq 조건으로 검색
      if (oSearchData.ver) {
        aFilterDataTarget = aFilterDataTarget.filter(sItem => sItem.ver === oSearchData.ver);
      }

      let aTreeData = [];
      if (aFilterDataTarget.length > 0) {
        let aflatData = await this._findUpper(aFilterDataTarget)      // 대상 데이터의 부모 데이터 찾고 데이터를 합쳐 Array 데이터 생성(treeSetting에 사용 가능하게 생성)
        aTreeData = await this._treeSetting(aflatData)            // tree구조로 바꿈      
        this._changeReset(); // 수정관련 값들 초기화
      }

      // 좌측 테이블 개수 설정
      this.byId("orgTitle").setText(`총 ${aFilterDataTarget.length} 개`);
      this.getView().setModel(new JSONModel(aTreeData), "orgModel") // 데이터 바인딩

      this.byId("treeTable").setBusy(false);
    },

    /**
     * @param {Array} aFilterDataTarget 검색칸의 searchField를 통해서 검색 조건에 해당하는 대상 객체를 모음
     * @returns 검색 조건에 해당하는 대상 객체의 모든 부모들을 aFlatData로부터 찾아서 tree 구조로 만들 리스트 형성
     */
    _findUpper: async function (aFilterDataTarget) {
      let aFlatData = await this._getData("/OrgTypeView"); // 새로 데이터 요청

      // 검색한 데이터의 parent가 있으면
      if (aFilterDataTarget[0].parent) {
        for (let i = 0; i < aFilterDataTarget.length; i++) { // 검색조건에 해당하는 데이터를 돌아가면서 부모 데이터 찾기
          if (aFilterDataTarget[i].parent) { // 해당 부모 데이터가 없는 ex: 최상위 데이터 일 경우 종료 
            if (!aFilterDataTarget.find(sItem => sItem.id === aFilterDataTarget[i].parent)) { // 해당 데이터의 부모가 만들고 있는 배열 안에 없을 경우 진행
              let oUpperData = aFlatData.find(sItem => sItem.id === aFilterDataTarget[i].parent) // 해당 데이터의 부모 찾기
              aFilterDataTarget.push(oUpperData) //검색조건에 데이터를 밀어넣음으로, 부모의 부모들도 확인 가능하게 진행
            }
          }
        }
      }

      return aFilterDataTarget; // 대상 데이터의 부모들을 포함한 데이터 
    },

    /**
     * @param {Array} aFlatData url통해서 받아 JSONModel화 시킨 배열 데이터
     * 맵 형성, 부모와 자식 관계 찾기, __metadata에 빈칸 지정으로 treeTable 바인딩시 빈칸이 출현하는 버그 회피
     */
    _treeSetting: function (aFlatData) {
      let aFlat = {};

      // 구조 생성전 맵으로 형성과 동시에 자식 객체 넣을 공간과 metadata 빈값으로 처리
      // flatData의 데이터를 data에 map 형식으로 입력
      for (const oRow of aFlatData) {
        let sKey = oRow['id']; // id 컬럼으로 key 형성
        aFlat[sKey] = oRow; // key 와 데이터 매핑
        aFlat[sKey].__metadata = ''; // key 해당객체에 __metadata의 값을 없앰(null 일 경우 빈칸 나타나는 현상 처리용)
        aFlat[sKey].children = []; // key 해당객체에 자식 객체 밀어넣을 속성 생성
      }

      // parent - child 관계 형성
      for (let i in aFlat) {
        let sParentkey = aFlat[i]?.parent; //자식 객체의 parent 값으로 부모키 설정
        if (aFlat[sParentkey]) { // 부모키 해당하는 객체가 있을경우(최상위 객체 제외)
          aFlat[sParentkey].children.push(aFlat[i]); // 부모 객체의 자식 속성에 자식 객체 밀어넣기 
        }
      }

      // 최상위 부모값 찾기
      let aRoot = [];
      for (let i in aFlat) {
        let sParentkey = aFlat[i].parent;
        if (!aFlat[sParentkey]) { // 부모값이 없는 최상위 값
          aRoot.push(aFlat[i]); // aRoot에 밀어넣기
        }
      }

      return aRoot;
    },

    /**
     * 수정에서 데이터 변경시 $$updateGroupId="update"를 통해서 데이터 수집
     * @param {sap.ui.base.Event} oEvent 
     */
    onChange: async function (oEvent) {
      let oUiModel = this.getView().getModel("uiModel").getData(); // 데이터 생성 혹은 추가시 uiModel 속성 업데이트용 모델
      let oChangeObject = oEvent.getSource().getBindingContext("orgModel").getObject(); // 변경시의 최종 데이터 가져옴

      let oModel = this.getOwnerComponent().getModel(); // 데이터 요청용 모델 바인딩
      let sBindingPathBase = "/OrgType" // 기본 path
      let sBindingPath = sBindingPathBase + "('" + oChangeObject.ccorg_cd + "')" //update용 path
      let aOrgTypeData = await this._getData(sBindingPathBase) // 데이터 새로 요청      

      let bFlag = aOrgTypeData.some(oData => oData.ccorg_cd === oChangeObject.ccorg_cd)
      //OrgType에 ccorg_cd key 를 통해서 데이터 있는지 없는지 확인
      if (bFlag) { //데이터 존재시 update, 데이터 없을시 create
        //update
        let oContext = oModel.bindContext(sBindingPath, undefined, {
          $$updateGroupId: "update"
        })

        oContext.getBoundContext().setProperty("org_tp", oChangeObject.org_tp); // 변경데이터를 context로 저장
        oContext.getBoundContext().setProperty("is_delivery", oChangeObject.is_delivery); // 변경데이터를 context로 저장
        oContext.getBoundContext().setProperty("is_total_cc", oChangeObject.is_total_cc); // 변경데이터를 context로 저장
        oUiModel.hasUpdatingChanges = oModel.hasPendingChanges("update") // uiModel의 update 관련 속성을 false -> true로 변경
      } else {
        // create
        if (oChangeObject.is_delivery === null) { oChangeObject.is_delivery = false } // notNull 속성 지정되있으므로, null 일경우 false로 지정

        let oBinding = oModel.bindList(sBindingPathBase, null, [], [], {
          $$updateGroupId: "create"
        });

        oBinding.create({
          ccorg_cd: oChangeObject.ccorg_cd, // key값 
          org_tp: oChangeObject.org_tp, // 입력된 데이터 
          is_delivery: oChangeObject.is_delivery, // 입력된 데이터 
          is_total_cc: oChangeObject.is_total_cc,
        })
        oUiModel.hasCreateChanges = oModel.hasPendingChanges("create") // uiModel의 create 관련 속성을 false -> true로 변경
      }

      this.getView().getModel("uiModel").refresh(); // 모델의 setProperty가 위에서 작동이 어려워서, 데이터를 밀어넣고 모델 초기화로 적용
    },

    /**
     * 데이터 불러오기
     * @param {String} sUrl 데이터 직접 바인딩 시 v4는 hierachy tree 구조 바인딩이 불가하므로, flatData 받아서 tree구조 만들기 위함.
     * @returns 
     */
    _getData: async function (sUrl) {
      let oModel = this.getOwnerComponent().getModel(); //manifest의 모델 바인딩
      let aContexts = await oModel.bindList(sUrl, null, null, null).requestContexts(0, 10000); //데이터 요청, 기본은 100개 지정이어서 데이터 늘림
      let aData = await Promise.all(aContexts.map(oContext => oContext.requestObject())); // 요청한 데이터 배열 데이터로 변환
      return aData;
    },


    // 우측 매핑 테이블 데이터 바인딩
    onOrgMapping: async function (oEvent) {
      const oContext = oEvent.getSource().getBindingContext("orgModel");
      console.log(oContext.getObject().name);
      this.getView().getModel("uiModel").setProperty("/ccorg_cd", oContext.getObject().ccorg_cd)

      this.getView().getModel("uiModel").setProperty("/name", oContext.getObject().name)
      const aFilter = [];
      aFilter.push(new Filter("origin_ccorg_cd", "EQ", oContext.getObject().ccorg_cd))


      let oModel = this.getOwnerComponent().getModel();
      let oUpdatedOrgContext = oModel.bindContext("/org_conversion_table_view");
      let oUpdatedOrgData = await oUpdatedOrgContext.requestObject();
      console.log(oUpdatedOrgData)

      this.getView().setModel(new JSONModel(oUpdatedOrgData), "oUpdatedOrgData");



      let oUpdatedOrgTable = this.byId("updatedOrgTable");

      // 테이블 바인딩
      oUpdatedOrgTable.bindRows({
        path: "/org_conversion_table_view",
        filters: aFilter,

        parameters: {
          $$updateGroupId: "accountUpdateGroup",
          $count: true
        },
        events: {
          dataRequested: function () {
            oUpdatedOrgTable.setBusy(true);
          }.bind(this),
          dataReceived: function (oEvent) {

            // Account Table Title 에 count 설정
            let oHeaderContext = oEvent.getSource().getHeaderContext();
            this.byId("updateOrgCount").setBindingContext(oHeaderContext);



            const aContexts = oEvent.getSource().getContexts();
            const aData = aContexts.map((ctx) => {
              const oData = ctx.getObject();
              return {
                ...oData,
                labor: oData.labar * 100,
                exp: oData.exp * 100,
                invest: oData.invest * 100,
                checkAll: false
              }
            })


            this.getView().setModel(new JSONModel({ rows: aData }), "convertedModel")
            oUpdatedOrgTable.setNoData("데이터가 없습니다.");
            oUpdatedOrgTable.setBusy(false);
          }.bind(this),
        },
      });
    },


    appendPercent: function (s) {
      return s + "%";
    },

    //행추가 행삭제 이벤트 
    onUpdateOrgTableButton: async function (oEvent, sFlag) {


      let oUpdatedOrgTable = this.byId("updatedOrgTable")
      const oBinding = oUpdatedOrgTable.getBinding("rows");
      if (sFlag === "Create") {
        const oToday = new Date();
        const sToday = oToday.getFullYear().toString() + String(oToday.getMonth() + 1).padStart(2, "0") + String(oToday.getDate()).padStart(2, "0");

        const oContext = await oBinding.create({
          origin_ccorg_cd: this.getView().getModel("uiModel").getProperty("/ccorg_cd"),
          convert_ccorg_cd: "",
          convert_std_dt: sToday,
          convert_end_dt: "",
          initial:Boolean(false) ,
          labor: 0,
          exp: 0,
          invest: 0
        })


        // const oCheckModel = this.getView().getModel("checkAllModel");
        // const aRows = oCheckModel.getProperty("/rows") || [];
        // aRows.push({
        //   path: oContext.getPath(),
        //   checkAll: false,
        //   applyValue: ""
        // })

        // oCheckModel.setProperty("/rows", aRows);

      } else if (sFlag === "Delete") {


        const aSelectData = oUpdatedOrgTable.getSelectedIndices();

        if (aSelectData.length === 0) {
          return
        }

        const oBinding = oUpdatedOrgTable.getBinding("rows");
        const aContexts = oBinding.getContexts();


        for (const iIndex of aSelectData) {
          const oContext = aContexts[iIndex];
          await oContext.delete();
        }
        oUpdatedOrgTable.clearSelection();
        console.log(aSelectData)
      }


      this.onInputLiveCheck();
    },

    /**
     * 조직 검색 Fragment Open
     * @param {Event} oEvent 
     */
    onOrgSelectDialogOpen: async function (oEvent) {
      let oSource = oEvent.getSource();
      let oContext = oSource.getBindingContext();

      this._orgSelectDialog = new OrgSingleSelect({
        fragmentController: this,
        bindingSource: oSource,
        returnValue: "org_ccorg_cd",
        afterSave: function () {
          let oSelectedData = this._orgSelectDialog._oSelectedData;

          oContext.setProperty("convert_ccorg_cd", oSelectedData.org_ccorg_cd);
          oContext.setProperty("convert_org_name", oSelectedData.org_name);
          this.onInputLiveCheck();

        }.bind(this),
      });

      this._orgSelectDialog.open();
    },

    onOrgSingleChange: function (oEvent) {
      let oSource = oEvent.getSource();
      let sValue = oEvent.getParameters()["value"];
      let aItems = oSource.getSuggestionItems();
      let oSelectedItem = aItems.find(oItem => oItem.getKey() === sValue);
      const oBindingContext = oSource.getBindingContext();

      // 조직 데이터 중 입력한 조직 유효성 검사
      if (!oSelectedItem) {
        oSource.setValueState("Error");

        // 올바르지 않은 코드일 때 개편조직명을 null로 설정
        oBindingContext.setProperty("convert_org_name", null);
      } else {
        oSource.setValueState("None");

        // 올바른 코드일 때 개편조직명 설정
        oBindingContext.setProperty("convert_org_name", oSelectedItem.getText());
      }
    },

    /**
     * 개편조직코드 Suggestion Item 클릭 이벤트
     * @param {Event} oEvent 
     */
    onSuggestionItemSelected: function (oEvent) {
      let oInput = /** @type {Input} */ (oEvent.getSource());
      let oSelectedItem = oEvent.getParameters()["selectedItem"];
      let oBindingContext = /** @type {V4Context} */ (oInput.getBindingContext());

      // 개편조직코드, 개편조직명 설정
      oBindingContext.setProperty("convert_ccorg_cd", oSelectedItem.getKey());
      oBindingContext.setProperty("convert_org_name", oSelectedItem.getText());
    },

    /**
     * 일괄적용 Input Formatter
     * @param {Boolean} bSelectAll 
     * @param {String} sLabor 
     * @param {String} sExp 
     * @param {String} sInvest 
     */
    formatSelectAll: function (bSelectAll, sLabor, sExp, sInvest) {
      if (bSelectAll && sLabor === sExp && sExp === sInvest) {
        let bCheck = false
        let iValue = sLabor.replaceAll?.(",", "");   // 콤마 제거
        let sPart;
        var oNumberFormat = NumberFormat.getFloatInstance({
            groupingEnabled: true,
            groupingSeparator: ',',
            groupingSize: 3,
            minFractionDigits:0,
            maxFractionDigits:2
        });
        if(sLabor.endsWith('.') || sLabor.endsWith('.0') || sLabor.endsWith('.00')){
          bCheck = true
          let aPart = iValue.split('.')
          iValue = aPart[0]
          sPart = aPart[1]
        }

        return bCheck ? oNumberFormat.format(iValue) + '.' + (sPart || '') :  oNumberFormat.format(iValue);
      } else {
        return null;
      }
    },

    // checkAll: function (oEvent) {
    //   const oSource = oEvent.getSource();
    //   if(oSource.getId().includes("allInput")){
    //     let iValue = oSource.getValue().replaceAll?.(",", "");   // 콤마 제거

    //     let oNumberFormat = NumberFormat.getIntegerInstance({
    //         groupingEnabled: true,
    //         groupingSeparator: ','
    //     });
    //     let bCheck = !!oNumberFormat.format(iValue)

    //     if(!bCheck){
    //       oSource.setValue(oSource.getLastValue())
    //       oSource.setValueState(coreLib.ValueState.Error);
    //       oSource.setValueStateText("숫자를 입력해주세요.");

    //       // ValueState를 해제하는 focusout 이벤트 설정
    //       oSource.attachBrowserEvent("focusout", function () {
    //           oSource.setValueState(coreLib.ValueState.None);
    //       }.bind(this));
    //     }else{
    //       oSource.setValue(oSource.getValue())
    //     }
    //   }
    //   const oHBox = oSource.getParent();

    //   const oCheckBox = oHBox.getItems().find(c => c.isA("sap.m.CheckBox"));
    //   const oInput = oHBox.getItems().find(c => c.isA("sap.m.Input"));

    //   const bSelected = oCheckBox?.getSelected();
    //   const sValue = oInput?.getValue();



    //   const oRow = oHBox.getParent();
    //   const aInputs = oRow.findAggregatedObjects(true, (c) =>
    //     c.isA && c.isA("sap.m.Input")
    //   );

    //   aInputs.forEach(oInput => {
    //     const sBindingPath = oInput.getBindingInfo("value")?.parts?.[0]?.path;
    //     if (["labor", "exp", "invest"].includes(sBindingPath)) {
    //       oInput.setEnabled(true)
    //     }
    //   })

    //   if (!bSelected) {
    //     oInput.setEnabled(false);
    //     oInput.setValue("");
    //     return;
    //   }
    // },

    /**
     * 일괄적용 Input Livechange 이벤트
     * @param {Event} oEvent 
     */
    onChangeSelectAll: function (oEvent) {
      const oSource = /** @type {Input} */ (oEvent.getSource());
      let oDom = oEvent.getSource().getFocusDomRef();
      let cursorLocation = Number(oDom.selectionStart) // 커서위치

      let sValue = oSource.getValue();
      let iValue = sValue.replaceAll?.(",", "");   // 콤마 제거
      let sLastValue = oSource.getLastValue()
      let oNumberFormat = NumberFormat.getIntegerInstance({
          groupingEnabled: true,
          groupingSeparator: ','
      });
      let bCheck = !!oNumberFormat.format(iValue)
      
      if (sValue.includes('.')) {
        let aPart = !bCheck ? sLastValue.split('.') : sValue.split('.');
        if (aPart[1].length > 2) {
          sValue = aPart[0] + '.' + aPart[1].substr(0, 2);
        }
      }

      if(!bCheck){
        sValue = sLastValue
        cursorLocation = cursorLocation === 1 ? cursorLocation : cursorLocation - 1
        oSource.setValueState(coreLib.ValueState.Error);
        oSource.setValueStateText("숫자를 입력해주세요.");

        // ValueState를 해제하는 focusout 이벤트 설정
        oSource.attachBrowserEvent("focusout", function () {
            oSource.setValueState(coreLib.ValueState.None);
        }.bind(this));
      }
      if(Number(sValue) > 100){
        oSource.setValueState(coreLib.ValueState.Error);
        oSource.setValueStateText("100 이하의 숫자를 입력하십시오.");
      }
      oSource.setValue(sValue)
      // 인건비, 경비, 투자비를 입력한 값으로 일괄 수정
      const oBindingContext = /** @type {V4Context} */ (oSource.getBindingContext());
      oBindingContext.setProperty("labor", sValue);
      oBindingContext.setProperty("exp", sValue);
      oBindingContext.setProperty("invest", sValue);

      // this.onInputLiveCheck();

      let oUpdatedOrgTable = this.byId("updatedOrgTable")
      let aContext = oUpdatedOrgTable.getBinding().getContexts()
      let iCost = 0
      aContext.forEach(con => {
        iCost += Number(con.getObject().labor)
      })
      if (iCost === 100) {
        this.byId("saveBtn").setEnabled(true)
      } else {
        this.byId("saveBtn").setEnabled(false)
      }
      oDom.setSelectionRange(cursorLocation, cursorLocation)
    },

    onInputLiveCheck: function (oEvent) {
      let oUpdatedOrgTable = this.byId("updatedOrgTable")
      const aRows = oUpdatedOrgTable.getRows();
      if(!oEvent) return 
      const oSource = oEvent.getSource();

      let oDom = oEvent.getSource().getFocusDomRef();
      let cursorLocation = Number(oDom.selectionStart) // 커서위치
      let sValue = oSource.getValue();
      let iValue = sValue.replaceAll?.(",", "");   // 콤마 제거
      let sLastValue = oSource.getLastValue()

      let oNumberFormat = NumberFormat.getIntegerInstance({
          groupingEnabled: true,
          groupingSeparator: ','
      });
      let bCheck = !!oNumberFormat.format(iValue)

      if (sValue.includes('.')) {
        let aPart = !bCheck ? sLastValue.split('.') : sValue.split('.');
        if (aPart[1].length > 2) {
          sValue = aPart[0] + '.' + aPart[1].substr(0, 2);
        }
      }

      if(!bCheck){
        sValue = sLastValue
        cursorLocation = cursorLocation === 1 ? cursorLocation : cursorLocation - 1
        oSource.setValueState(coreLib.ValueState.Error);
        oSource.setValueStateText("숫자를 입력해주세요.");

        // ValueState를 해제하는 focusout 이벤트 설정
        oSource.attachBrowserEvent("focusout", function () {
            oSource.setValueState(coreLib.ValueState.None);
        }.bind(this));
      }
      oSource.setValue(oNumberFormat.format(sValue.replaceAll?.(",", "")))

      let iLaborSum = 0;
      let iExpenseSum = 0;
      let iInvestSum = 0;
      let bCodeFilled =true;

      //개편조직 코드 빈값 체크
      const oBinding = oUpdatedOrgTable.getBinding("rows");
      const aContexts = oBinding.getContexts(0,oBinding.getLength());
      bCodeFilled= aContexts.every((oContext)=>{
        const sCode = oContext.getProperty("convert_ccorg_cd");
        console.log(sCode)
        return !!sCode;
      })
      


      aRows.forEach((oRow) => {
        const aInputs = oRow.findAggregatedObjects(true, (c) =>
          c.isA && c.isA("sap.m.Input")
        );

        aInputs.forEach((oInput) => {
          const sBindingPath = oInput.getBindingInfo("value")?.parts?.[0]?.path;
          let sVal = oInput.getValue()
          let val = parseFloat(sVal) || 0

          if (sBindingPath === "labor") {
            iLaborSum += val;
          } else if (sBindingPath === "exp") {
            iExpenseSum += val;
          } else if (sBindingPath === "invest") {
            iInvestSum += val;
          }

        });
      });



      if (iLaborSum == 100 && iExpenseSum == 100 && iInvestSum == 100 && bCodeFilled) {
        this.byId("saveBtn").setEnabled(true)
      } else {
        this.byId("saveBtn").setEnabled(false)
      }
      oDom.setSelectionRange(cursorLocation, cursorLocation)
    },


    /**
     * 테이블 행 선택 이벤트
     * 
     */
    onUpdatedOrgTableSelect: function (oEvent) {
      let oTable = oEvent.getSource();

      // 선택한 행이 있을 때 true로 설정
      let isSelected = oTable.getSelectedIndices().length > 0;
      this.byId("deleteOrg").setEnabled(isSelected);
    },



    /**
     * 수정 저장 버튼 로직     
     * @param {sap.ui.base.Event} oEvent 
     * @param {String} sFlag 
     */
    onFooterButton: async function (oEvent, sFlag) {
      if (sFlag === "edit") { // 수정 버튼 클릭
        this.getView().getModel("uiModel").setProperty("/edit", true); //edit속성에 따라 버튼이 나타나고 사라지는 역할 수행
      } else if (sFlag === "save") { // 저장
        MessageBox.warning("저장하시겠습니까?", {
          title: "저장",
          actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL], // 메시지 박스에 확인과 취소 버튼
          emphasizedAction: MessageBox.Action.OK, //OK 버튼을 강조
          onClose: async function (/**@type{String}*/sAction) {
            if (sAction === "OK") { // 확인 버튼 눌렀을 시
              let oModel = this.getOwnerComponent().getModel(); // manist 지정 model 바인딩
              await Promise.all([ // create, update로 만든 context 전부 실행
                oModel.submitBatch("create"),
                oModel.submitBatch("update"),
              ]).then(// 저장 성공 시                
                function () {
                  MessageToast.show("저장이 완료되었습니다.");
                  this._dataSetting(); // 데이터 새로불러오기

                  // this._changeReset();
                }.bind(this)).catch(function (oError) {// 저장 실패 시
                  MessageToast.show("저장에 실패하였습니다.");
                }.bind(this));

            }
          }.bind(this)
        })
      } else if (sFlag === "cancel") {     // 취소     
        let oUiModel = this.getView().getModel("uiModel").getData() // 분기 처리를 위해 uiModel 가져옴
        let bFlag = !oUiModel.hasUpdatingChanges && !oUiModel.hasCreateChanges; // 변경되거나 추가된 내용이 있는지 없는지에 따라 분기 설정        
        if (bFlag) { //변경 사항 없을시 
          // 데이터 요청

          this._dataSetting();

          this._changeReset();
          // uiModel의 edit를 false로 되돌리는 코드 대신 변경된 점 초기화 및, uiModel의 속성을 원래대로 돌리는 코드 사용
        } else { //변경 사항 있을시 
          MessageBox.warning("작성된 내용은 저장되지 않습니다. 취소하시겠습니까?", {
            title: "취소 확인",
            actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL], // 메시지 박스에 확인과 취소 버튼 
            emphasizedAction: MessageBox.Action.OK, //OK 버튼을 강조
            onClose: async function (sAction) {
              if (sAction === "OK") { // 확인 버튼 눌렀을 시
                // 데이터 요청
                this._dataSetting();
                // 변경된 점 초기화 및, uiModel의 속성을 원래대로 초기화
                this._changeReset();
              }
            }.bind(this)
          })
        }
      }
    },

    /**
         * 타임스탬프를 날짜로 변경하는 포매터
         * @param {String} sValue 타임스탬프
         */
    onFormatDate: function (sValue) {
      // 값이 없을 때 Return
      if (!sValue) {
        return;
      } else {
        // // 연-월-일로 반환
        // let oDateInstance = DateFormat.getDateInstance({
        //   pattern: "yyyy-MM-dd"
        // });

        // return oDateInstance.format(new Date(sValue));
        const sDate = sValue.substring(0, 4) + "-" + sValue.substring(4, 6) + "-" + sValue.substring(6, 8);
        return sDate;
      }
    },

    /**
     * uiModel 초기화와 변경사항 초기화
     */
    _changeReset: function () {
      // uiModel 초기화
      this.getView().setModel(new JSONModel({
        edit: false,
        hasUpdatingChanges: false,
        hasCreateChanges: false,
      }), "uiModel");

      // 변경사항 초기화
      let oModel = this.getView().getModel();
      oModel.resetChanges("create");
      oModel.resetChanges("update");
    },

    onSearchReset: async function () {//검색창 초기화
      let aTreeData; // return 관련 데이터
      let oUiModel = this.getView().getModel("uiModel").getData() //분기처리를 위해 모델 가져옴
      let bFlag = !oUiModel.hasUpdatingChanges && !oUiModel.hasCreateChanges; // 변경되거나 추가된 내용이 있는지 없는지에 따라 분기 설정              

      if (bFlag) {
        // searchModel 초기화
        this.getView().setModel(new JSONModel(), "searchModel")
        // table 초기화      
        this._dataSetting();
        MessageToast.show("검색조건이 초기화되었습니다.")
        const oTable= this.byId("updatedOrgTable");
        oTable.unbindRows();

      } else { //수정사항이 존재할경우 검색 클릭시 메시지 박스 출현
        MessageBox.warning("작성된 내용은 저장되지 않습니다. 초기화하시겠습니까?", {
          title: "초기화 확인",
          actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
          emphasizedAction: MessageBox.Action.OK,
          onClose: async function (/**@type{String}*/sAction) {
            if (sAction === "OK") {
              // searchModel 초기화
              this.getView().setModel(new JSONModel(), "searchModel")
              // table 초기화      
              this._dataSetting();
              MessageToast.show("검색조건이 초기화되었습니다.")
              const oTable= this.byId("updatedOrgTable");
              oTable.unbindRows();
            }
          }.bind(this)
        })
      }
    },

    onSelectionChange: function (oEvent) {
      let aSelectData = []; //선택된 데이터의 키를 모을 배열
      let aSelectList = oEvent.getSource().getSelectedItems() //이벤트로부터 선택된 아이템들의 정보 가져옴
      aSelectList.forEach(
        function (oSelect) {
          aSelectData.push(oSelect.getKey()) //선택된 아이템들의 키를 배열에 모음
        })

      if (aSelectData[0]) {//배열의 첫번째 값이 없을 경우에는 /ort_tp에 null을 setting 하여 검색에서 빈 배열 검색하는 경우를 회피
        this.getView().getModel("searchModel").setProperty("/org_tp", aSelectData)
      } else {
        this.getView().getModel("searchModel").setProperty("/org_tp", null)
      }


    },


    //기존 연결 데이터 전부 삭제 
    //delete_yn  변경
    allDelete: async function () {
      //메세지박스 출력
      let isConfirm = await new Promise((resolve) => {
        MessageBox["warning"]("연결을 전체 삭제하시겠습니까?", {
          title: "연결 전체 삭제",
          actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
          emphasizedAction: MessageBox.Action.OK,
          onClose: function (oAction) {
            if (oAction === "OK") {
              resolve(true);
            } else {
              resolve(false);
            }
          }
        })
      });

      // 취소 시 닫기
      if (!isConfirm) return;

      const oModel = this.getView().getModel();
      const oDeleteBinding = oModel.bindList("/org_conversion", undefined, undefined, undefined, {
        $$updateGroupId: "allDelete"
      })
      const aDeleteContexts = await oDeleteBinding.requestContexts(0, Infinity);

      aDeleteContexts.forEach(oContext => {
        oContext.setProperty("delete_yn", true);
      })
      await oModel.submitBatch("allDelete");


    },


    onEdit: function () {

      const sName = this.getView().getModel("uiModel").getProperty("/name")
      if (!sName) {
        MessageToast.show("기존 조직을 선택하세요.");
        return
      }

      this.aDeleteData = [];
      this.getView().getModel("uiModel").setProperty("/edit", true)


    },

    onSave: async function () {
      //메세지박스 출력
      let isConfirm = await new Promise((resolve) => {
        MessageBox["information"]("저장하시겠습니까?", {
          title: "조직 매핑 저장",
          actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
          emphasizedAction: MessageBox.Action.OK,
          onClose: function (oAction) {
            if (oAction === "OK") {
              resolve(true);
            } else {
              resolve(false);
            }
          }
        })
      });

      // 취소 시 닫기
      if (!isConfirm) return;

      const oModel = this.getView().getModel();
      const oTable = this.byId("updatedOrgTable");
      const aContexts = oTable.getBinding("rows").getContexts();

      const originOrgcd = this.getView().getModel("uiModel").getProperty("/ccorg_cd");
      const originOrgName = this.getView().getModel("uiModel").getProperty("/name");

      const aResults = [];
      aContexts.forEach((oContext) => {
        const oData = oContext.getObject();

        if (oData.labor && oData.labor !== "0" && oData.labor !== "0.00") {
          aResults.push({
            origin_ccorg_cd: oData.origin_ccorg_cd,
            origin_org_name: originOrgName,
            convert_ccorg_cd: oData.convert_ccorg_cd,
            convert_org_name: oData.convert_org_name || "",
            convert_std_dt: oData.convert_std_dt,
            convert_end_dt: "99991231",
            convert_tp: "labor",
            ratio: parseFloat(oData.labor).toFixed(2)

          })
        }

        if (oData.exp && oData.exp !== "0" && oData.exp !== "0.00") {
          aResults.push({
            origin_ccorg_cd: oData.origin_ccorg_cd,
            origin_org_name: originOrgName,
            convert_ccorg_cd: oData.convert_ccorg_cd,
            convert_org_name: oData.convert_org_name || "",
            convert_std_dt: oData.convert_std_dt,
            convert_end_dt: "99991231",
            convert_tp: "exp",
            ratio: parseFloat(oData.exp).toFixed(2)

          })
        }

        if (oData.invest && oData.invest !== "0" && oData.invest !== "0.00") {
          aResults.push({
            origin_ccorg_cd: oData.origin_ccorg_cd,
            origin_org_name: originOrgName,
            convert_ccorg_cd: oData.convert_ccorg_cd,
            convert_org_name: oData.convert_org_name || "",
            convert_std_dt: oData.convert_std_dt,
            convert_end_dt: "99991231",
            convert_tp: "invest",
            ratio: parseFloat(oData.invest).toFixed(2)

          })
        }
      })
      //기존 비율 삭제
      const oDeleteBinding = oModel.bindList("/org_conversion", undefined, undefined, undefined, {
        $$updateGroupId: "updateOrg"
      })
      const aDeleteContexts = await oDeleteBinding.requestContexts(0, Infinity);

      const aTargetContexts = aDeleteContexts.filter(oContext => {
        const oData = oContext.getObject();
        return oData.origin_ccorg_cd === originOrgcd;
      })


      aTargetContexts.map(oContext => oContext.delete("updateOrg"));


      //새로운 비율 입력
      let oListBinding = await oModel.bindList("/org_conversion", undefined, undefined, undefined, {
        $$updateGroupId: "updateOrg"
      })

      aResults.forEach(oResult => {
        oListBinding.create(oResult)
      })



      //submitBatch
      Promise.all([
        oModel.submitBatch("updateOrg")

      ]).then(() => {
        MessageToast.show("업로드되었습니다.");
        this.getView().getModel("uiModel").setProperty("/edit", false)

      }).catch((oError) => {
        MessageToast.show("오류가 발생했습니다.");
        this.getView().getModel("uiModel").setProperty("/edit", false)
        console.log(oError)
      })



      if (oModel.hasPendingChanges) {
        oModel.resetChanges();
      }


      this.getView().getModel("uiModel").setProperty("/edit", false)
      this.onSearch("notSearch");
    },





    onCancel: async function () {
      const oModel = this.getView().getModel();
      let oUpdatedOrgTable = this.byId("updatedOrgTable");
      const oBinding = oUpdatedOrgTable.getBinding("rows");


      //메세지박스 출력
      let isConfirm

      if (oBinding.hasPendingChanges) {
        isConfirm = await new Promise((resolve) => {
          MessageBox["warning"]("작성된 내용은 저장되지 않습니다. 취소하시겠습니까?", {
            title: "취소 확인",
            actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
            emphasizedAction: MessageBox.Action.OK,
            onClose: function (oAction) {
              if (oAction === "OK") {
                resolve(true);
                oUpdatedOrgTable.getRows().forEach(row => {
                  let oRow = row.getCells().find(r => r.getId().includes('allBox'))
                  oRow.getItems()[1].setValueState(coreLib.ValueState.None)
                })
              } else {
                resolve(false);
              }
            }
          })
        });
      }

      // 취소 시 닫기
      if (!isConfirm) return;

      oBinding.resetChanges();


      this.getView().getModel("uiModel").setProperty("/edit", false)

      // oUpdatedOrgTable.unbindRows();
      // this.onSearch("notSearch");



    },

  });
});