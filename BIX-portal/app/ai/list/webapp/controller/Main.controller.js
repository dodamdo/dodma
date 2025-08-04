sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
],
    function (
        Controller,
        JSONModel,
        Filter,
        FilterOperator,
    ) {
        "use strict";

        /**
         * @typedef {sap.ui.base.Event} Event
         */
        return Controller.extend("bix.ai.list.controller.Main", {
            onInit: function () {
                const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteMain");
                myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
            },

            onMyRoutePatternMatched: async function () {
                this._setTopOrgModel();
            },

            /**
             * 
             * @param {Event} oEvent 
             */
            onOpenTab: function (oEvent) {
                let oContext = oEvent.getParameters()["rowContext"];
                let sId = oContext.getObject("ID");
                const sHash = window.location.origin;

                let oToday = new Date();
                let sYear = String(oToday.getFullYear());
                let sMonth = String(oToday.getMonth()).padStart(2, "0");
                const oData = this.getView().getModel("topOrgModel").getData();

                const w = 1200;
                const h = 820;

                const dualScreenLeft = window.screenLeft !== undefined ? window.screenLeft : window.screenX;
                const dualScreenTop = window.screenTop !== undefined ? window.screenTop : window.screenY;

                const width = window.innerWidth
                    ? window.innerWidth
                    : document.documentElement.clientWidth
                        ? document.documentElement.clientWidth
                        : screen.width;

                const height = window.innerHeight
                    ? window.innerHeight
                    : document.documentElement.clientHeight
                        ? document.documentElement.clientHeight
                        : screen.height;

                const left = dualScreenLeft + (width - w) / 2;
                const top = dualScreenTop + (height - h) / 2;

                const newTabConfig = `width=${w},height=${h},top=${top},left=${left},scrollbars=yes,resizable=yes`;

                switch (sId) {
                    case "weekly":
                        window.open(sHash + "/main/aiReportWeek.html#/PipelineWeekly", "_blank", newTabConfig);
                        break;
                    case "monthly": //MainMonthly
                        window.open(sHash + "/main/aiReportMonth.html#/MainMonthly", "_blank", newTabConfig);
                        sessionStorage.setItem("aiReport", JSON.stringify({
                            orgId: oData.org_id,
                            type: oData.org_tp,
                            title: oData.org_name,
                            year: sYear,
                            month: sMonth
                        }));
                        break;
                }
            },

            /**
            * 최상위 조직 값 모델 설정
            */
            _setTopOrgModel: async function () {
                const andFilter = new Filter([
                    new Filter("org_id", FilterOperator.NE, null),
                    new Filter([
                        new Filter("org_parent", FilterOperator.EQ, null),
                        new Filter("org_parent", FilterOperator.EQ, ''),
                    ], false)
                ], true)

                // 전사조직 모델 세팅
                const oModel = this.getOwnerComponent().getModel();
                const oBinding = oModel.bindList("/org_full_level", undefined, undefined, andFilter)
                await oBinding.requestContexts().then((aContext) => {
                    const aData = aContext.map(ctx => ctx.getObject());
                    this.getView().setModel(new JSONModel(aData[0]), "topOrgModel");
                })
            },
        });
    });
