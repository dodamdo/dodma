sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/control/Modules",
    "bix/common/library/util/Formatter",
    "sap/m/MessageToast",
    "sap/ui/core/EventBus",
],
    /**
     * @param {typeof sap.ui.core.mvc.Controller} Controller
     */
    function (
        Controller,
        JSONModel,
        Modules,
        formatter,
        MessageToast,
        EventBus,
    ) {
        "use strict";

        return Controller.extend("bix.admin.publish.controller.PublishManagement", {
            formatter: formatter,
            _oEventBus: EventBus.getInstance(),

            onInit: function () {
                const myRoute = this.getOwnerComponent().getRouter().getRoute("PublishManagement");
                myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
            },

            onMyRoutePatternMatched: async function (oEvent) {
                Modules.setIconTab(oEvent); // hash 값 , 새로고침 시 메뉴, 사이드메뉴 select 모듈함수

                this._bindTable();

                this.getView().setModel(new JSONModel({ deleteEnabled: false }), "ui");

            },

            _bindTable: function () {
                const oTable = this.byId("DashBoardTable");

                oTable.bindRows({
                    path: 'publish>/dashboard_list',
                    parameters: {
                        $orderby: 'use_yn desc',
                        $filter: 'delete_yn ne true',
                        $$updateGroupId: "DashBoard",
                        $count: true
                    },
                    events: {
                        dataRequested: function () {
                            oTable.setBusy(true);
                        }.bind(this),
                        dataReceived: function (oEvent) {
                            const iDataCount = oTable.getBinding("rows").getLength();
                            this.getView().setModel(new JSONModel({ count: iDataCount }), 'uiModel')
                            oTable.clearSelection();
                            oTable.setNoData("데이터가 없습니다.");
                            oTable.setBusy(false);
                        }.bind(this),
                    },
                })
                oTable.getBinding('rows').refresh();
            },

            onCreate: function () {
                this.getOwnerComponent().getRouter().navTo('RouteCreatePage');
            },

            onNavDetail: function (oEvent) {
                const oCellControl = oEvent.getParameter("cellControl");
                if (oCellControl instanceof sap.m.Switch) { return; }

                const sPath = oEvent.getParameters().rowBindingContext?.getPath()
                if (!sPath) return;
                const sId = sPath.slice(sPath.indexOf("(") + 1, sPath.lastIndexOf(")"));
                this.getOwnerComponent().getRouter().navTo('PublishManagementDetail', { seq: sId });
            },

            onDelete: async function () {
                let oModel = this.getView().getModel("publish");
                let oTable = this.byId('DashBoardTable')
                let aIndicies = this.byId('DashBoardTable').getSelectedIndices();
                aIndicies.sort((a, b) => b - a);

                Modules.messageBoxConfirm('warning', "삭제하시겠습니까?", "삭제").then(async (bCheck) => {
                    if (bCheck) {
                        for (const iIdx of aIndicies) {
                            let sPath = oTable.getBinding("rows").getContexts()[iIdx].getPath();
                            let oDeleteContext = oModel.bindContext(sPath, null, { $$updateGroupId: "DashBoard" })
                            oDeleteContext.getBoundContext().setProperty("delete_yn", true)
                        }
                        oModel.submitBatch("DashBoard").then(() => {
                            MessageToast.show("삭제가 완료되었습니다.")
                            this.byId("DashBoardTable").getBinding('rows').refresh();
                        }).catch(e => {
                            MessageToast.show("삭제를 실패하였습니다.")
                        })
                    } else {
                        MessageToast.show("삭제가 취소되었습니다.")
                        oTable.clearSelection();
                    }
                })
            },

            onSelectionChange: function () {
                let aIndicies = this.byId('DashBoardTable').getSelectedIndices();
                let bDeleteEnabled = aIndicies.length > 0;
                this.getView().getModel("ui").setProperty("/deleteEnabled", bDeleteEnabled);
            },

            onActivation: async function (oEvent) {
                let oSwitch = oEvent.getSource();
                let oTable = this.byId("DashBoardTable")
                let oContext = oSwitch.getBindingContext("publish");
                let oModel = oContext.getModel();
                let bOriginState = oContext.getProperty("use_yn")
                let bStateFlag = oEvent.getParameter("state");
                let iTableLength = oTable.getBinding("rows").getLength()
                let aContexts = oTable.getBinding("rows").getContexts(0, iTableLength);

                if (!bStateFlag) {
                    Modules.messageBox('warning', "모든 템플릿 비활성화는 할 수 없습니다.");
                    oSwitch.setState(!bStateFlag);
                    // oContext.setProperty("use_yn", !bOriginState)
                } else {
                    oSwitch.setState(!bStateFlag);
                    Modules.messageBoxConfirm('information', "대시보드에는 하나의 템플릿만 활성화될 수 있습니다." + '\n'
                        + "선택한 템플릿으로 변경하시겠습니까?",
                        "대시보드 템플릿 변경").then(async (bCheck) => {
                            if (bCheck) {
                                aContexts.forEach((ctx) => {
                                    if (ctx !== oContext && ctx.getProperty("use_yn") === true) {
                                        ctx.setProperty("use_yn", false);
                                    }
                                })
                                oContext.setProperty("use_yn", true);
                                oModel.submitBatch("DashBoard")
                            } else {
                                oSwitch.setState(!bOriginState);
                            }
                        })
                }
            },
        });
    });
