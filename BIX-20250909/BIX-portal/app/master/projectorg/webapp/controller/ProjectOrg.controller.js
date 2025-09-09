sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/control/Modules",
    "sap/m/MessageToast",
], (Controller, JSONModel, Modules, MessageToast) => {
    "use strict";

    return Controller.extend("bix.master.projectorg.controller.ProjectOrg", {
        onInit() {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteProjectOrg");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },

        onMyRoutePatternMatched: async function (oEvent) {
            Modules.setIconTab(oEvent); // hash 값 , 새로고침 시 메뉴, 사이드메뉴 select 모듈함수
            // 초기 모델 설정
            await this._setModel();

        },
        _setModel: async function () {
            const oModel = this.getOwnerComponent().getModel();
            
            this.getView().setModel(new JSONModel({
                prj_nm: "",
                prj_no: "",
                tag: "C"
            }), "searchModel");

            let aVersion = await oModel.bindContext('/Version').requestObject();
            let aVersionData = aVersion.value.filter(ver => ['C','P','Y'].includes(ver.tag)).map(ver => ({year:ver.year, month:ver.month, tag:ver.tag}))

            aVersionData.sort((a,b) => {
                if(a.year !== b.year){
                    return a.year - b.year
                }
                return a.month - b.month
            })

            this.getView().setModel(new JSONModel(aVersionData), "dateModel");

            this.onSetModel();
        },
        onSetModel: async function(){
            this.getView().setBusy(true);
            let oTable = this.byId("projectOrgTable");
            let oSearchData = this.getView().getModel("searchModel").getData();
            let sTag = oSearchData.tag
            let oDate = this.getView().getModel("dateModel").getData().find(data => data.tag === sTag)

            // 파라미터
            let sBindingPath  = `/get_project_org(year='${oDate.year}',month='${oDate.month}')`
            const oPlModel = this.getOwnerComponent().getModel("pl");

            await oPlModel.bindContext(sBindingPath).requestObject()
                .then(async (oResult) => {

                    // _sBindingPath 설정
                    oTable._sBindingPath = sBindingPath;   
                    this.getView().setModel(new JSONModel(oResult.value),"prjModel");

                    let aValue = oResult.value.filter(data => data.year === oDate.year && data.month === oDate.month )
                    
                    oTable.setModel(new JSONModel(aValue),'prj')
        
        
                    let oHorizontalScroll = oTable._getScrollExtension().getHorizontalScrollbar();
                    oHorizontalScroll?.scrollTo(0, 0);
        
                    oTable.setFirstVisibleRow(0)
            })
            this.getView().setBusy(false);
        },

        onFormatValue: function (iValue1) {
            return Modules.valueFormat('', iValue1, '', 'tooltip')
        },

        onSearch: async function (oEvent, sFlag) {
            this.getView().setBusy(true);

            if (sFlag === "refresh") {
                this.getView().setModel(new JSONModel({
                    prj_nm: "",
                    prj_no: "",
                    tag: "C"
                }), "searchModel");
                this.onSearch('','search')
                MessageToast.show("검색조건이 초기화되었습니다.")
            }else{

                let oTable = this.byId('projectOrgTable');
                let oData = oTable.getModel('prjModel').getData()
                let oSearchData = this.getView().getModel("searchModel").getData();
                let sTag = oSearchData.tag
                let oDateData = this.getView().getModel("dateModel").getData().find(data => data.tag === sTag)

                let aValue = oData.filter(data => data.year === oDateData.year && data.month === oDateData.month )
                
                // 프로젝트 번호로 검색
                if (oSearchData.prj_no) {
                    aValue = aValue.filter(data => !!data.prj_no && data.prj_no.toLowerCase().includes(oSearchData.prj_no.toLowerCase()))
                }
    
                //프로젝트 명
                if (oSearchData.prj_nm) {
                    aValue = aValue.filter(data => !!data.prj_nm && data.prj_nm.toLowerCase().includes(oSearchData.prj_nm.toLowerCase()))
                }
                
                oTable.setModel(new JSONModel(aValue),'prj')

                // 가로스크롤 초기화
                let oHorizontalScroll = oTable._getScrollExtension().getHorizontalScrollbar();
                oHorizontalScroll?.scrollTo(0, 0);

                // 세로스크롤 초기화
                oTable.setFirstVisibleRow(0)

                MessageToast.show("검색이 완료되었습니다.")
            }


            this.getView().setBusy(false);
        },
    });
});