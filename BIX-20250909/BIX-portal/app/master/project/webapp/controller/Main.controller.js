sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel"
], (Controller, JSONModel) => {
    "use strict";

    /**
     * @typedef {sap.ui.base.Event} Event
     * @typedef {sap.m.Input} Input
     * @typedef {sap.ui.model.json.JSONModel} JSONModel
     */
    return Controller.extend("bix.master.project.controller.Main", {
        /**
         * 초기 실행 메소드
         */
        onInit: function () {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteMain");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },

        /**
         * 프로젝트 목록 페이지 라우팅 시 실행 코드
         */
        onMyRoutePatternMatched: async function (oEvent) {
            const aToolbar = this.byId('toggleContainer').getContent();
            aToolbar[0].firePress();
        },

        onSearch: function (oEvent, sFlag) {
            const oModel = this.getView().getModel('visibleModel')

            const oView = this.byId(oModel.getData().table)

            if (oView) {
                const oController = oView.getController();
                oController.onSearch(oEvent, sFlag);
            }


            // const oSearchModel = this.getOwnerComponent().getModel('searchModel')
            // oSearchModel.setProperty('/sFlag', sFlag);
        },

        // 위의 카테고리 토글버튼에 따른 검색
        onTogglePress: function (oEvent) {
            const aToolbar = this.byId('toggleContainer').getContent();
            const sPressedKey = oEvent.getSource().getText();

            const menuConfig = {
                Project: { label1: '프로젝트번호', label2: '' },
                Account: { label1: 'Account', label2: '고객사' },
                Unknown: { label1: '', label2: '' },
            }

            const oLabels = menuConfig[sPressedKey] || { label1: "", label2: "" };

            // 선택된버튼을 제외하고는 pressed false로 변경
            aToolbar.forEach((oControl) => {
                oControl.setPressed(false)
            })

            oEvent.getSource().setPressed(true);
            const oModel = this.getView().getModel('visibleModel')
            if (oModel) {
                oModel.setProperty('/table', sPressedKey)
                oModel.setProperty('/labels', oLabels)
            }
            // this.getOwnerComponent().getModel("uiModel").setProperty("/table", sPressedKey);

            const oView = this.byId(oModel.getData().table)

            if (oView) {
                const oController = oView.getController();
                oController.onSearch(oEvent,);
            }

            this.getOwnerComponent().setModel(new JSONModel(), "searchModel");
        },

    });
});