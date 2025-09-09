sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/m/MessageToast",
    "sap/m/Dialog",
    "sap/m/Button",
    "sap/m/Input",
    "sap/m/Label",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Select",
    "sap/ui/core/Item"
],
    function (
        Controller,
        JSONModel,
        ODataModel,
        MessageToast,
        Dialog,
        Button,
        Input,
        Label,
        VBox,
        HBox,
        Select,
        Item
    ) {
        "use strict";

        return Controller.extend("bix.ai.list.controller.Main", {
            onInit: function () {
                const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteMain");
                myRoute.attachPatternMatched(this._setAiReportModel, this);
            },

            _setAiReportModel: async function () {
                try {
                    const oModel = new ODataModel({
                        serviceUrl: "../odata/v4/report/",
                        synchronizationMode: "None",
                        operationMode: "Server"
                    });

                    const oBinding = oModel.bindList("/Report");
                    
                    await oBinding.requestContexts().then((aContext) => {
                        const aReportData = aContext.map(ctx => {
                            const oData = ctx.getObject();
                            return {
                                ID: oData.id || "",
                                title: oData.name || oData.description || "",
                                type: oData.type || "",
                                description: oData.description || "",
                                route_template: oData.route_template || "",
                                createdby: oData.created_by || "",
                                createdAt: oData.created_at ? 
                                    new Date(oData.created_at).toLocaleDateString('ko-KR') : ""
                            };
                        });

                        // 주간(W) 먼저, 그 다음 월간(M), 같은 타입 내에서는 제목순
                        aReportData.sort((a, b) => {
                            if (a.type !== b.type) return a.type === 'W' ? -1 : 1;
                            return a.title.localeCompare(b.title);
                        });
                        
                        this.getView().setModel(new JSONModel({ values: aReportData }), "aiModel");
                    });
                } catch (error) {
                    console.error("AI 리포트 목록 로드 실패:", error);
                    MessageToast.show("보고서 목록을 불러오는데 실패했습니다.");
                }
            },

            /**
             * 보고서 탭 열기 - 중앙 위치
             */
            onOpenTab: function (oEvent) {
                const oReportData = oEvent.getParameters()["rowContext"].getObject();
                
                sessionStorage.removeItem("aiReportAuth");
                
                const oAuthPayload = {
                    IsAll: true,
                    ts: Date.now()
                };
                sessionStorage.setItem("aiReportAuth", JSON.stringify(oAuthPayload));
                
                const sUrl = window.location.origin + "/" + oReportData.route_template;
                
                // 중앙 위치 계산
                const w = 1200, h = 820;
                const left = (screen.width - w) / 2;
                const top = (screen.height - h) / 2;
                
                const config = `width=${w},height=${h},left=${left},top=${top},scrollbars=yes,resizable=yes`;
                window.open(sUrl, "_blank", config);
            },

            /**
             * 스냅샷 생성 다이얼로그
             */
            onCreateSnapshot: function() {
                this._openSnapshotDialog();
            },

            onCreateSnapshotFromTable: function(oEvent) {
                const oReportData = oEvent.getParameters()["rowContext"].getObject();
                this._openSnapshotDialog(oReportData);
            },

            _openSnapshotDialog: function(oReportData = null) {
                const today = new Date();
                const currentYear = today.getFullYear();
                const currentMonth = (today.getMonth() + 1).toString().padStart(2, '0');
                const currentWeek = Math.ceil(today.getDate() / 7);

                const oDialog = new Dialog({
                    title: "보고서 스냅샷 생성",
                    contentWidth: "500px",
                    content: new VBox({
                        items: [
                            this._createDialogField("보고서 ID:", "reportIdInput", oReportData?.ID || "", "250px"),
                            this._createDialogField("연도:", "yearInput", currentYear.toString(), "100px"),
                            this._createMonthSelect(currentMonth),
                            this._createWeekSelect(currentWeek.toString()),
                            this._createDialogField("조직 ID:", "orgIdInput", "", "200px")
                        ]
                    }),
                    beginButton: new Button({
                        text: "생성",
                        type: "Emphasized",
                        press: () => {
                            this._handleSnapshotCreation();
                            oDialog.close();
                        }
                    }),
                    endButton: new Button({
                        text: "취소",
                        press: () => oDialog.close()
                    }),
                    afterClose: () => oDialog.destroy()
                });

                oDialog.open();
            },

            _createDialogField: function(labelText, inputId, value, width) {
                return new HBox({
                    alignItems: "Center",
                    items: [
                        new Label({ text: labelText, width: "120px" }),
                        new Input({
                            id: inputId,
                            value: value,
                            width: width,
                            placeholder: inputId === "orgIdInput" ? "조직 ID를 입력하세요" : ""
                        })
                    ]
                }).addStyleClass("sapUiMediumMarginBottom");
            },

            _createMonthSelect: function(selectedMonth) {
                const months = Array.from({length: 12}, (_, i) => 
                    new Item({ 
                        key: (i + 1).toString().padStart(2, '0'), 
                        text: `${i + 1}월` 
                    })
                );

                return new HBox({
                    alignItems: "Center",
                    items: [
                        new Label({ text: "월:", width: "120px" }),
                        new Select({
                            id: "monthSelect",
                            selectedKey: selectedMonth,
                            width: "100px",
                            items: months
                        })
                    ]
                }).addStyleClass("sapUiMediumMarginBottom");
            },

            _createWeekSelect: function(selectedWeek) {
                const weeks = [
                    new Item({ key: "", text: "선택 안함" }),
                    ...Array.from({length: 5}, (_, i) => 
                        new Item({ key: (i + 1).toString(), text: `${i + 1}주차` })
                    )
                ];

                return new HBox({
                    alignItems: "Center",
                    items: [
                        new Label({ text: "주차 (선택):", width: "120px" }),
                        new Select({
                            id: "weekSelect",
                            selectedKey: selectedWeek,
                            width: "100px",
                            items: weeks
                        })
                    ]
                }).addStyleClass("sapUiMediumMarginBottom");
            },

            _handleSnapshotCreation: function() {
                const getValue = (id) => sap.ui.getCore().byId(id).getValue?.() || sap.ui.getCore().byId(id).getSelectedKey?.();
                
                const sReportId = getValue("reportIdInput").trim();
                const sYear = getValue("yearInput").trim();
                const sMonth = getValue("monthSelect");
                const sWeek = getValue("weekSelect");
                const sOrgId = getValue("orgIdInput").trim();
                
                // 필수 값 검증
                const required = [
                    { value: sReportId, message: "보고서 ID는 필수 입력 항목입니다." },
                    { value: sYear, message: "연도는 필수 입력 항목입니다." },
                    { value: sMonth, message: "월은 필수 선택 항목입니다." },
                    { value: sOrgId, message: "조직 ID는 필수 입력 항목입니다." }
                ];

                for (const item of required) {
                    if (!item.value) {
                        MessageToast.show(item.message);
                        return;
                    }
                }
                
                this._callSnapshotAPI(sReportId, sYear, sMonth, sWeek, sOrgId);
            },

            _callSnapshotAPI: function(sReportId, sYear, sMonth, sWeek, sOrgId) {
                const sType = sWeek ? 'W' : 'M';
                const sReportPeriod = sWeek ? `${sYear}-${sMonth}-W${sWeek}` : `${sYear}-${sMonth}`;
                
                const sUrl = `/odata/v4/report/create_snapshot` +
                    `(type='${sType}',report_id='${sReportId}',report_period='${sReportPeriod}',target_org_id='${sOrgId}')`;

                MessageToast.show(`${sReportId} 스냅샷 생성을 시작합니다. (${sReportPeriod})`);

                jQuery.ajax({
                    url: sUrl,
                    type: "GET",
                    success: () => MessageToast.show(`${sReportId} 스냅샷이 성공적으로 생성되었습니다. (${sReportPeriod})`),
                    error: (oError) => {
                        const sErrorMsg = oError.responseJSON?.error?.message || "스냅샷 생성 중 오류가 발생했습니다";
                        MessageToast.show(`${sErrorMsg} (${sReportPeriod})`);
                    }
                });
            }
        });
    });