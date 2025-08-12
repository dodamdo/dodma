sap.ui.define([
    "sap/ui/core/Fragment",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/control/Modules",
    "sap/m/MessageToast",
    "sap/ui/core/ComponentContainer",
    "sap/ui/core/EventBus"
],
    function (
        Fragment, Controller, JSONModel, Modules, MessageToast, ComponentContainer, EventBus
    ) {
        "use strict";

        let MenuSeq;

        return Controller.extend("bix.ai.report.controller.ReportCreate", {
            _aWidgetList: [],
            _oEventBus: EventBus.getInstance(),
            _oComponent: [],
            onInit: function () {
                const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteReportCreate");
                myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
                const myRouteEdit = this.getOwnerComponent().getRouter().getRoute("ReportListUpdate");
                myRouteEdit.attachPatternMatched(this.onMyRoutePatternMatchedEdit, this);
            },

            onMyRoutePatternMatched: async function (oEvent) {
                // 필드 초기화
                await this._onClear();

                this.addSlide();
                this._aWidgetList = [];

                // let oWorkPageBuilderData = {
                //     visualizations: {
                //         nodes: []
                //     },
                //     workPage: {
                //         // id: "standard-workpage",
                //         contents: {
                //             descriptor: {
                //                 value: {
                //                     title: "",
                //                     description: ""
                //                 },
                //                 schemaVersion: "3.2.0"
                //             },
                //             rows: [
                //             ]
                //         },
                //         usedVisualizations: { nodes: [] }
                //     }
                // };

                MenuSeq = null;
                this.getView().setModel(new JSONModel({}), "publishModel");

                this.getView().setModel(new JSONModel({ edit: false }), "uiModel");

                let oModel = this.getOwnerComponent().getModel("publish");   // getModel() 의 파라미터는 모델명
                let sWidgetPath = `/get_all_card_list`;  // 함수 명과 함수에 들어가는 파라미터
                const oWidgetBinding = oModel.bindContext(sWidgetPath);
                let oWidgetRequest = await oWidgetBinding.requestObject();
                this._setHome(oWidgetRequest.value, []);
            },

            onMyRoutePatternMatchedEdit: async function (oEvent) {
                // 필드 초기화
                await this._onClear();


                // this.addSlide();
                this._setUiModel();

                this._aWidgetList = [];
                // WorkPageBuilderData = {
                //     visualizations: {
                //         nodes: []
                //     },
                //     workPage: {
                //         // id: "standard-workpage",
                //         contents: {
                //             descriptor: {
                //                 value: {
                //                     title: "Home",
                //                     description: ""
                //                 },
                //                 schemaVersion: "3.2.0"
                //             },
                //             rows: [
                //             ]
                //         },
                //         usedVisualizations: { nodes: [] }
                //     }
                // };

                MenuSeq = oEvent.getParameter('arguments').seq;

                let oPublishModel = this.getOwnerComponent().getModel("publish");   // getModel() 의 파라미터는 모델명
                let oAiModel = this.getOwnerComponent().getModel("ai");

                let sDashBoardPath = `/report_dashboard('${MenuSeq}')?$expand=content`;  // 함수 명과 함수에 들어가는 파라미터
                const oDashBoardBinding = oAiModel.bindContext(sDashBoardPath);
                let aDashBoardRequestContexts = await oDashBoardBinding.requestObject();
                this.getView().setModel(new JSONModel(aDashBoardRequestContexts), "publishModel");

                let sWidgetPath = `/get_all_card_list`;  // 함수 명과 함수에 들어가는 파라미터

                const oWidgetBinding = oPublishModel.bindContext(sWidgetPath);
                let oWidgetRequest = await oWidgetBinding.requestObject();

                let sContentPath = `/get_ai_content(dashboard_id='${MenuSeq}')`;  // 함수 명과 함수에 들어가는 파라미터
                const oContentBinding = oAiModel.bindContext(sContentPath);
                let oContentRequest = await oContentBinding.requestObject();

                this._setHome(oWidgetRequest.value, oContentRequest.value);
                // if (sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content.mAssociations.component + '---workPageBuilder--workPage')) {
                //     sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content.mAssociations.component + '---workPageBuilder--workPage').setBreakpoint('st-lp-4')
                // }
            },

            _setUiModel: function () {
                let dToday = new Date();
                let month = dToday.getMonth() + 1;
                let firstDayOfMonth = new Date(dToday.getFullYear(), dToday.getMonth(), 1);
                let dayOfMonth = dToday.getDate();
                let firstWeekday = firstDayOfMonth.getDay();
                let weekNumber = Math.ceil((dayOfMonth + firstWeekday) / 7);
                let date = month + "월 " + weekNumber + "주차";
                this.getView().setModel(new JSONModel({ "edit": true, "date": date }), "uiModel");
            },

            onSave: async function () {
                let oModel = this.getOwnerComponent().getModel("ai");
                if (this.getView().getModel("uiModel").getProperty("/edit")) {
                    Modules.messageBoxConfirm("information", "저장하시겠습니까?",
                        "게시물 저장").then(async (bCheck) => {
                            if (bCheck) {
                                let oPublishData = this.getView().getModel("publishModel").getData();
                                let oTarget = [], oContent = [];
                                let oData = this.oComponent.getPageData();
                                let oRows = oData.workPage.contents.rows;
                                for (let i = 0; i < oRows.length; i++) {
                                    let oTemp = {
                                        title: oRows[i].descriptor.value.title,
                                        dashboard_ID: MenuSeq,
                                        ui_seq: i,
                                        Child: []
                                    }
                                    oContent.push(oTemp);
                                    for (let j = 0; j < oRows[i].columns.length; j++) {
                                        let oTemp2 = {
                                            ui_seq: j,
                                            column_width: oRows[i].columns[j].descriptor.value.columnWidth,
                                            Child: []
                                        }
                                        oTemp.Child.push(oTemp2);
                                        for (let k = 0; k < oRows[i].columns[j].cells.length; k++) {
                                            let oTemp3 = {
                                                ui_seq: k,
                                                Child: []
                                            }
                                            oTemp2.Child.push(oTemp3);
                                            for (let z = 0; z < oRows[i].columns[j].cells[k].widgets.length; z++) {
                                                let oTemp4 = {
                                                    title: "",
                                                    sub_title: "",
                                                    ui_seq: z,
                                                    widget_id: oRows[i].columns[j].cells[k].widgets[z].visualization.id,
                                                }
                                                oTemp3.Child.push(oTemp4);
                                            }
                                        }
                                    }
                                }

                                let oBinding = oModel.bindContext(`/report_dashboard('${MenuSeq}')`, undefined, undefined, undefined, {
                                    $$updateGroupId: "UpdateDashBoard"
                                });
                                oBinding.getBoundContext().setProperty("name", oPublishData.name);

                                let oConentBinding = oModel.bindList(`/report_list`, undefined, undefined, undefined, {
                                    $filter: `dashboard_ID eq '${MenuSeq}'`,
                                    $$updateGroupId: "UpdateContent"
                                });
                                let aContentContext = await oConentBinding.requestContexts()
                                for (const oContext of aContentContext) {
                                    oContext.delete();
                                }
                                // oBinding.getBoundContext().setProperty("content",oContent);
                                for (const oContentItem of oContent) {
                                    oConentBinding.create(oContentItem);
                                }
                                oModel.submitBatch("UpdateContent").then(async () => {
                                    this.getOwnerComponent().getModel("ai").refresh();
                                    Modules.MessageToastCUDMsg("U");
                                    this.getOwnerComponent().getRouter().navTo('PublishManagementDetail', { seq: MenuSeq });
                                })
                            }
                        })
                }
                else {
                    let oPublishData = this.getView().getModel("publishModel").getData();
                    if (!oPublishData.name) {
                        MessageToast.show("제목을 입력해주세요.")
                        return;
                    }
                    Modules
                        .messageBoxConfirm(
                            "information",
                            "저장하시겠습니까?",
                            "게시물 저장"
                        )
                        .then(async (bCheck) => {
                            if (bCheck) {
                                let oContent = [];
                                let aCarouselPages = this.byId("containerSwipe").getPages()
                                for (let i = 0; i < aCarouselPages.length; i++) {
                                    let pageNum = i + 1;
                                    let oComponent = aCarouselPages[i].getComponentInstance();
                                    let oData = oComponent.getPageData();
                                    let oRows = oData.workPage.contents.rows;
                                    for (let i = 0; i < oRows.length; i++) {
                                        let oTemp = {
                                            title: oRows[i].descriptor.value.title,
                                            page: pageNum,
                                            ui_seq: i,
                                            Child: []
                                        }
                                        oContent.push(oTemp);
                                        for (let j = 0; j < oRows[i].columns.length; j++) {
                                            let oTemp2 = {
                                                page: pageNum,
                                                ui_seq: j,
                                                column_width: oRows[i].columns[j].descriptor.value.columnWidth,
                                                Child: []
                                            }
                                            oTemp.Child.push(oTemp2);
                                            for (let k = 0; k < oRows[i].columns[j].cells.length; k++) {
                                                let oTemp3 = {
                                                    ui_seq: k,
                                                    Child: [],
                                                    page: pageNum
                                                }
                                                oTemp2.Child.push(oTemp3);
                                                for (let z = 0; z < oRows[i].columns[j].cells[k].widgets.length; z++) {
                                                    let oTemp4 = {
                                                        title: "",
                                                        sub_title: "",
                                                        ui_seq: z,
                                                        page: pageNum,
                                                        widget_id: oRows[i].columns[j].cells[k].widgets[z].visualization.id,
                                                        Child: []
                                                    }
                                                    oTemp3.Child.push(oTemp4);
                                                }
                                            }
                                        }
                                    }

                                    if (oContent.length < 0) {
                                        MessageToast.show("생성할 메뉴가 없습니다.")
                                    }
                                }
                                let oTemp = {
                                    name: oPublishData.name,
                                    content: oContent,
                                };
                                let oBinding = oModel.bindList("/report_dashboard", undefined, undefined, undefined, {
                                    $$updateGroupId: "AddDashBoard"
                                });
                                oBinding.create(oTemp)

                                if (oModel.hasPendingChanges("AddDashBoard")) {
                                    oModel.submitBatch("AddDashBoard").then(async () => {
                                        this.getOwnerComponent().getModel("ai").refresh();
                                        MessageToast.show("메뉴가 생성되었습니다.")
                                        this.getOwnerComponent().getRouter().navTo('ReportList');
                                    })
                                } else {
                                    MessageToast.show("생성할 메뉴가 없습니다.")
                                    this.getOwnerComponent().getModel("ai").refresh();
                                    return;
                                }
                            }
                        })
                }
            },
            onEdit: function () {
                this.byId('workpagesBuilder').removeStyleClass("detail");
                this.oComponent.setEditMode(true);
                this.getView().getModel("uiModel").setProperty("/edit", false)
            },
            onCancel: async function () {
                await Modules.messageBoxConfirm(
                    "warning",
                    "작성된 내용은 저장되지 않습니다. 취소하시겠습니까?",
                    "취소 확인"
                ).then(async (bCheck) => {
                    if (bCheck) {
                        this.onNavBack();
                    }
                });
            },

            addSlide: function () {
                let oSwipe = this.byId("containerSwipe");
                let slideIndex = oSwipe.getPages().length;
                let oComponent = new ComponentContainer({
                    name: "bix.common.library.home.library.ushell.components.workPageBuilder",
                    width: "100%",
                    height: "100%",
                    manifest: false,
                    componentCreated: this.workPageBuilderComponentCreated.bind(this),
                    async: true,
                })
                oSwipe.addPage(oComponent);

                setTimeout(() => {
                    oSwipe.next();
                }, 0.1)
            },

            workPageBuilderComponentCreated: async function (oEvent) {
                let oSwipe = this.byId("containerSwipe");
                let slideIndex = oSwipe.getPages().length;

                let oWorkPageBuilderData = {
                    visualizations: {
                        nodes: []
                    },
                    workPage: {
                        // id: "standard-workpage",
                        contents: {
                            descriptor: {
                                value: {
                                    title: "",
                                    description: ""
                                },
                                schemaVersion: "3.2.0"
                            },
                            rows: [
                            ]
                        },
                        usedVisualizations: { nodes: [] }
                    }
                };

                let Visualizations = JSON.parse(this._aWidgetList);
                Visualizations.forEach(viz => {
                    oWorkPageBuilderData.visualizations.nodes.push(JSON.parse(viz.src));
                    oWorkPageBuilderData.workPage.usedVisualizations.nodes.push(JSON.parse(viz.src));
                });

                let oCreatedComponent = oEvent.getParameter("component");
                oCreatedComponent = oEvent.getParameter("component");
                oCreatedComponent.setShowPageTitle(false);
                oCreatedComponent.setNavigationDisabled(true);
                oCreatedComponent.setEditMode(true);

                let fnGetVisualizations = (oEvent) => {
                    let iSkip = oEvent.getParameter("pagination").skip;
                    let iTop = oEvent.getParameter("pagination").top;
                    let aTypes = oEvent.getParameter("types") || [];
                    let sSearchTerm = oEvent.getParameter("search");
                    let aVisualizations = oWorkPageBuilderData.visualizations.nodes;
                    if (aTypes.length > 0) {
                        aVisualizations = aVisualizations.filter(function (oViz) {
                            return aTypes.indexOf(oViz.type) > -1;
                        });
                    }
                    if (sSearchTerm) {
                        aVisualizations = aVisualizations.filter(function (oViz) {
                            return oViz.descriptor.value["sap.app"].title.indexOf(sSearchTerm) > -1;
                        });
                    }
                    // Fake server call time
                    setTimeout(() => {
                        oCreatedComponent.setVisualizationData({
                            visualizations: {
                                totalCount: aVisualizations.length,
                                nodes: aVisualizations.slice(iSkip, iSkip + iTop)
                            }
                        });
                    }, 0);
                }

                oCreatedComponent.attachEvent("visualizationFilterApplied", fnGetVisualizations, this);
                oCreatedComponent.setPageData(oWorkPageBuilderData);
                this._oEventBus.publish("create", "refresh");
            },

            _setHome: async function (aWidgetData, content) {
                await this._cardSetting(aWidgetData);

                this._aWidgetList = JSON.stringify(this._aWidgetList);
                // 수정일 때 콘텐츠 삽입
                if (this.getView().getModel("uiModel").getProperty("/edit")) {
                    await this._contentSetting(content);
                }
            },

            _cardSetting: function (aWidgetData) {
                aWidgetData.forEach(oData => {
                    let oWidget = Modules.cardSetting(oData);
                    this._aWidgetList.push({
                        id: oWidget.id,
                        src: JSON.stringify(oWidget),
                        type: oWidget.type
                    })
                })
            },

            _contentSetting: function (data) {
                if (data.length === 0) {
                    WorkPageBuilderData.workPage.contents.rows = [];
                }

                for (let i = 0; i < data.length; i++) {
                    let oTemp = {
                        descriptor: {
                            schemaVersion: "3.2.0",
                            value: { title: data[i].title }
                        },
                        columns: []
                    }
                    WorkPageBuilderData.workPage.contents.rows.push(oTemp)
                    for (let j = 0; j < data[i].children.length; j++) {
                        let oTemp2 = {
                            descriptor: {
                                schemaVersion: "3.2.0",
                                value: { columnWidth: data[i].children[j].column_width }
                            },
                            cells: []
                        }
                        WorkPageBuilderData.workPage.contents.rows[i].columns.push(oTemp2);

                        for (let k = 0; k < data[i].children[j].children.length; k++) {
                            let oTemp3 = {
                                widgets: []
                            }
                            WorkPageBuilderData.workPage.contents.rows[i].columns[j].cells.push(oTemp3)
                            for (let z = 0; z < data[i].children[j].children[k].children.length; z++) {
                                let oTemp3 = {
                                    visualization: { id: data[i].children[j].children[k].children[z].widget_id }
                                }
                                WorkPageBuilderData.workPage.contents.rows[i].columns[j].cells[k].widgets.push(oTemp3)
                            }
                        }
                    }
                }
            },

            onFieldCheck: function (oEvent) {
                Modules.fieldCheck(oEvent.getSource());
            },

            onNavBack: function () {
                // Modules.getSalesThis().onBusyIndicatorShow();
                // let sTarget = this.byId('publishType').getSelectedKey()
                let oSwipe = this.byId("containerSwipe");
                oSwipe.destroyPages();
                this.getOwnerComponent().getRouter().navTo('ReportList');
            },
            onNotInput: function (oEvent) {
                let sIn = oEvent.getSource().getValue();
                oEvent.getSource().setValue(sIn.slice(0, -1));
            },

            /**
             * 필드 초기화
             */
            _onClear: function () {
                Modules.globalClear("Clear", this);
                Modules.globalClear("Input", this);
                Modules.globalClear("Required", this);
            },
        });
    });
