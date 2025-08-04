sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/EventBus",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
],
    /**
     * @param {typeof sap.ui.core.mvc.Controller} Controller
     */
    function (
        Controller,
        JSONModel,
        EventBus,
        Filter,
        FilterOperator
    ) {
        "use strict";

        /**
        * @param {typeof sap.ui.core.mvc.Controller} Controller
        * @typedef {sap.ui.base.Event} Event
        */
        return Controller.extend("bix.ai.list.controller.AccountMonthly", {
            _oEventBus: EventBus.getInstance(),
            onInit: async function () {
                // 모델 설정
                await this._setModel();

                this._oEventBus.subscribe("aireport", "uiModel", this._setUiChange, this);
                this._oEventBus.subscribe("aireport", "uiSelectModel", this._setUiChange, this);
            },

            /**
             * 모델 설정
             */
            _setModel: async function () {
                this.getView().setModel(new JSONModel({ bFlag: false }), "uiModel");

                // 최상위 조직 필터
                const oFilter = new Filter([
                    new Filter("org_id", FilterOperator.NE, null),
                    new Filter([
                        new Filter("org_parent", FilterOperator.EQ, null),
                        new Filter("org_parent", FilterOperator.EQ, ''),
                    ], false)
                ], true)

                // 전사조직 모델 세팅
                const oModel = this.getOwnerComponent().getModel();
                const oBinding = oModel.bindList("/org_full_level", undefined, undefined, oFilter)
                await oBinding.requestContexts().then((aContext) => {
                    const aData = aContext.map(ctx => ctx.getObject());
                    this.getView().setModel(new JSONModel(aData[0]), "topOrgModel");
                })
            },

            _setUiChange: function (sChanner, sEventId, oData) {
                const oTopOrgData = this.getView().getModel("topOrgModel").getData();
                if (oData.org_id !== oTopOrgData.org_id) {
                    this.getView().getModel("uiModel").setProperty("/bFlag", true)
                } else {
                    this.getView().getModel("uiModel").setProperty("/bFlag", false)
                }
            },

            onPageChanged: function (oEvent) {
                // 초기 페이지 라우팅시 다른페이지 테이블은 병합이 되지않아 // 테이블 페이지 이동 시 재호출
                const checkPageId = String(oEvent.getParameter("activePages"))
                if (checkPageId === "3") {  // 테이블이 있는 페이지 index  
                    let oSessionData = JSON.parse(sessionStorage.getItem("aiReport"))
                    this._oEventBus.publish("aireportTable", "qualified", oSessionData)
                }
            },
        });
    });
