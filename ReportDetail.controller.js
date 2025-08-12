sap.ui.define([
    "sap/m/library",
    "sap/ui/core/library",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/home/library/ushell/utils/workpage/WorkPageVizInstantiation",
    "bix/common/library/home/library/ushell/components/workPageBuilder/controller/WorkPageBuilder.accessibility",
    "bix/common/library/home/library/ushell/components/workPageBuilder/controller/WorkPageBuilder.layout",
    "sap/ui/integration/library",
    "bix/common/library/control/Modules",
    "sap/ui/core/ComponentContainer",
],
    function (
        mLibrary,
        coreLibrary,
        Controller,
        JSONModel,
        WorkPageVizInstantiation,
        WorkPageBuilderAccessibility,
        WorkPageBuilderLayoutHelper,
        integrationLibrary,
        Modules,
        ComponentContainer,
    ) {
        "use strict";

        let MenuSeq, WorkPageBuilderData, oI18n, CONFIGURATION_LEVELS;
        let MIN_GRID_COLUMN_WIDTH, MAX_GRID_COLUMN_WIDTH, MAX_COLUMNS_PER_ROW, STEP_SIZE;
        let ValueState, LoadState, InvisibleMessageMode, CardPreviewMode, aVisualizations;

        return Controller.extend("bix.ai.report.controller.ReportDetail", {
            _aWidgetList: [],

            onInit: function () {
                // this._globalVarSet();
                const myRoute = this.getOwnerComponent().getRouter().getRoute("ReportDetail");
                myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
            },

            onMyRoutePatternMatched: async function (oEvent) {
                this._aWidgetList = [];

                // WorkPageBuilderData = {
                //     visualizations: {
                //         nodes: []
                //     },
                //     workPage: {
                //         id: "standard-workpage",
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

                let oAiModel = this.getOwnerComponent().getModel("ai");
                let sDashBoardPath = `/report_dashboard('${MenuSeq}')`;
                const oDashBoardBinding = oAiModel.bindContext(sDashBoardPath);

                let oPublishModel = this.getOwnerComponent().getModel("publish");
                let sWidgetPath = `/get_all_card_list`;
                const oWidgetBinding = oPublishModel.bindContext(sWidgetPath);

                let sContentPath = `/get_ai_content(dashboard_id='${MenuSeq}')`;
                const oContentBinding = oAiModel.bindContext(sContentPath);

                const [oDashBoardRequest, oWidgetRequest, oContentRequest] = await Promise.all([
                    oDashBoardBinding.requestObject(),
                    oWidgetBinding.requestObject(),
                    oContentBinding.requestObject(),
                ]);
                this.getView().setModel(new JSONModel(oDashBoardRequest), "publishModel");

                this._setHome(oWidgetRequest.value, oContentRequest.value);

                // if (sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content[1].mAssociations.component + '---workPageBuilder--workPage')) {
                //     sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content[1].mAssociations.component + '---workPageBuilder--workPage').setBreakpoint('st-lp-4')
                // }
            },

            /**
             * 수정 모드로 변경
             */
            onEdit: function () {
                this.getOwnerComponent().getRouter().navTo('ReportListUpdate', { seq: MenuSeq });
            },

            onPDF: async function () {
                let oPdfObject = document.querySelector(".workPage");

                new html2canvas(oPdfObject, { scale: 2 }).then((canvas) => {
                    const imgData = canvas.toDataURL("image/png");
                    const pdf = new window.jspdf.jsPDF({
                        orientation: "portrait",
                        unit: "mm",
                        format: "a4"
                    })
                    const imgProps = pdf.getImageProperties(imgData);
                    const pdfWidth = pdf.internal.pageSize.getWidth();
                    const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
                    pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
                    pdf.save("capture.pdf");
                })
            },

            onCancel: function () {
                // this.getOwnerComponent().getRouter().navTo('ReportListTarget', { target: sTarget });
                this.getOwnerComponent().getRouter().navTo("ReportList");
            },

            _setHome: async function (aWidgetData, aContentData) {
                // 위젯 목록 추가
                await this._cardSetting(aWidgetData);

                await this._contentSetting(aContentData);

                // this.setWidgetData();
                // if (this.oComponent) {
                //     this.oComponent.setPageData(WorkPageBuilderData);
                // }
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

            _contentSetting: function (aContentData) {
                // 데이터가 없을 때
                if (aContentData.length === 0) {
                    aContentData = [];
                }

                let oSwipe = this.byId("containerSwipe");

                aContentData.forEach((oContent) => {
                    let oCreatedComponent = new ComponentContainer({
                        name: "bix.common.library.home.library.ushell.components.workPageBuilder",
                        width: "100%",
                        height: "100%",
                        manifest: false,
                        // componentCreated: this.workPageBuilderComponentCreated.bind(this),
                        async: true,
                    })

                    let oWorkPageBuilderData = {
                        visualizations: {
                            nodes: []
                        },
                        workPage: {
                            // id: "standard-workpage",
                            contents: {
                                descriptor: {
                                    value: {
                                        title: "Home",
                                        description: ""
                                    },
                                    schemaVersion: "3.2.0"
                                },
                                rows: []
                            },
                            usedVisualizations: { nodes: [] }
                        }
                    };

                    // 위젯 목록 추가
                    this._aWidgetList.forEach(viz => {
                        oWorkPageBuilderData.visualizations.nodes.push(JSON.parse(viz.src));
                        oWorkPageBuilderData.workPage.usedVisualizations.nodes.push(JSON.parse(viz.src));
                    });

                    oContent.children.forEach((oRow) => {
                        let oNewRow = {
                            descriptor: {
                                schemaVersion: "3.2.0",
                                value: { title: oRow.title }
                            },
                            columns: []
                        }

                        oRow.children.forEach((oColumn) => {
                            let oNewColumn = {
                                descriptor: {
                                    schemaVersion: "3.2.0",
                                    value: { columnWidth: oColumn.column_width }
                                },
                                cells: []
                            }

                            oColumn.children.forEach((oCell) => {
                                let oNewCell = {
                                    widgets: []
                                }

                                // oCell.

                                // oCell.forEach((oWidget) => {
                                let oNewWidget = {
                                    visualization: { id: oCell.widget_id }
                                }
                                oNewCell.widgets.push(oNewWidget);
                                // })

                                oNewColumn.cells.push(oNewCell);
                            });

                            oNewRow.columns.push(oNewColumn);
                        });

                        oWorkPageBuilderData.workPage.contents.rows.push(oNewRow);
                    });

                    // 생성된 후의 이벤트 실행
                    oCreatedComponent.attachComponentCreated((oEvent) => {
                        let oComponent = oEvent.getParameter("component");
                        oComponent.setShowPageTitle(false);
                        oComponent.setNavigationDisabled(true);
                        oComponent.attachEvent("visualizationFilterApplied", this.getVisualizations, this);
                        // if (WorkPageBuilderData.workPage.contents.rows.length > 0) {
                        //     oCreatedComponent.setPageData({});
                        // } else {
                        oComponent.setPageData(oWorkPageBuilderData);
                        // }
                        // sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content[1].mAssociations.component + '---workPageBuilder--workPage').setBreakpoint('st-lp-4')
                    })

                    oSwipe.addPage(oCreatedComponent);
                });
            },

            _globalVarSet: async function () {
                ValueState = coreLibrary.ValueState;
                CONFIGURATION_LEVELS = ["PR", "CO", "PG" /*, "US"*/];
                MIN_GRID_COLUMN_WIDTH = 6;
                MAX_GRID_COLUMN_WIDTH = 24;
                STEP_SIZE = 2;
                MAX_COLUMNS_PER_ROW = 4; //섹션 갯수
                LoadState = mLibrary.LoadState;
                InvisibleMessageMode = coreLibrary.InvisibleMessageMode;
                CardPreviewMode = integrationLibrary.CardPreviewMode;

                this.oWorkPageBuilderAccessibility = new WorkPageBuilderAccessibility();
                this.oWorkPageVizInstantiation = await WorkPageVizInstantiation.getInstance();
            },

            workPageBuilderComponentCreated: function (oEvent) {
                let oCreatedComponent = oEvent.getParameter("component");
                oCreatedComponent.setShowPageTitle(false);
                oCreatedComponent.setNavigationDisabled(true);
                oCreatedComponent.attachEvent("visualizationFilterApplied", this.getVisualizations, this);
                // if (WorkPageBuilderData.workPage.contents.rows.length > 0) {
                //     oCreatedComponent.setPageData({});
                // } else {
                oCreatedComponent.setPageData(WorkPageBuilderData);
                // }
                // sap.ui.getCore().byId(this.byId('workpagesBuilder').mAggregations.content[1].mAssociations.component + '---workPageBuilder--workPage').setBreakpoint('st-lp-4')
            },

            getVisualizations: function (oEvent) {
                let iSkip = oEvent.getParameter("pagination").skip;
                let iTop = oEvent.getParameter("pagination").top;
                let aTypes = oEvent.getParameter("types") || [];
                let sSearchTerm = oEvent.getParameter("search");
                let aVisualizations = WorkPageBuilderData.visualizations.nodes;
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
                setTimeout(function () {
                    this.oComponent.setVisualizationData({
                        visualizations: {
                            totalCount: aVisualizations.length,
                            nodes: aVisualizations.slice(iSkip, iSkip + iTop)
                        }
                    });
                }.bind(this), 2000);
            },

            // setWidgetData: function () {
            //     let Visualizations = JSON.parse(widgetlist);
            //     Visualizations.forEach(viz => {
            //         WorkPageBuilderData.visualizations.nodes.push(JSON.parse(viz.src));
            //         WorkPageBuilderData.workPage.usedVisualizations.nodes.push(JSON.parse(viz.src));
            //     });
            // },
        });
    });
