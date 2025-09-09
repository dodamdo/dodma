sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "bix/common/library/control/Modules",
    "sap/ui/core/EventBus",
    "sap/m/MessageBox",
    "sap/ui/core/Fragment",
    "sap/ui/core/library",
    "sap/ui/core/format/NumberFormat",
], (Controller, JSONModel, MessageToast, Filter, FilterOperator, Modules, EventBus, MessageBox, Fragment, coreLib, NumberFormat) => {
    "use strict";

    /**
     * @typedef {sap.ui.base.Event} Event
     * @typedef {sap.m.Input} Input
     * @typedef {sap.ui.model.json.JSONModel} JSONModel
     */
    return Controller.extend("bix.master.projectmap.controller.ProjectMap", {
        _oEventBus: EventBus.getInstance(),
        _pendingCreateData: new Map(),
        _aComboBoxList: {
            "prj_tp_cd": "",
            "deal_stage_cd": "",
            "dgtr_task_cd": "",
            "biz_tp_account_cd": "",
            "cls_rsn_tp_cd": "",
            "bd_n1_cd": "",
            "bd_n2_cd": "",

        },
        /**
         * 초기 실행 메소드
         */
        onInit: function () {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("ProjectMap");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },

        /**
         * 프로젝트 목록 페이지 라우팅 시 실행 코드
         */
        onMyRoutePatternMatched: async function (oEvent) {
            this.getView().setBusy(true);
            Modules.setIconTab(oEvent); // hash 값 , 새로고침 시 메뉴, 사이드메뉴 select 모듈함수
            // 초기 모델 설정
            await this._setModel();

            // 모델 속성 변경 시 발생하는 이벤트
            this.getOwnerComponent().getModel().attachPropertyChange(function (oEvent) {
                this.getView().getModel("uiModel").setProperty("/hasPendingChanges", true);
            }.bind(this))

            this.getView().setBusy(false);
        },

        /**
         * 초기 모델 설정
         */
        _setModel: async function () {
            // 검색창 , UI 초기화
            this.getView().setModel(new JSONModel({ edit: false, hasPendingChanges: false }), "uiModel");


            let oModel = this.getOwnerComponent().getModel()
            let oCodeContext = oModel.bindContext("/GetCodeItemView(category='if_source')/Set");
            let oCodeData = await oCodeContext.requestObject();
            this.getView().setModel(new JSONModel(oCodeData.value), "codeModel");

            let oPrjTpCdContext = oModel.bindContext("/GetCodeItemView(category='project_type')/Set");
            let oPrjTpCdData = await oPrjTpCdContext.requestObject();
            this.getView().setModel(new JSONModel(oPrjTpCdData.value), "prjtpcdModel");
            this._aComboBoxList["prj_tp_cd"] = { model: "prjtpcdModel", key: "value", text: "name" };

            let oDealStageContext = oModel.bindContext("/GetCodeItemView(category='deal_stage_code')/Set");
            let oDealStageData = await oDealStageContext.requestObject();
            this.getView().setModel(new JSONModel(oDealStageData.value), "dealstageModel");
            this._aComboBoxList["deal_stage_cd"] = { model: "dealstageModel", key: "value", text: "name" };

            let oCloseReasonContext = oModel.bindContext("/GetCodeItemView(category='close_reason')/Set");
            let oCloseReasonData = await oCloseReasonContext.requestObject();
            this.getView().setModel(new JSONModel(oCloseReasonData.value), "closereasonModel");
            this._aComboBoxList["cls_rsn_tp_cd"] = { model: "closereasonModel", key: "value", text: "name" };

            let oBD1Context = oModel.bindContext("/GetCodeItemView(category='BD1')/Set");
            let oBD1Data = await oBD1Context.requestObject();
            this.getView().setModel(new JSONModel(oBD1Data.value), "bd1Model");
            this._aComboBoxList["bd_n1_cd"] = { model: "bd1Model", key: "value", text: "name" };


            let oBD2Context = oModel.bindContext("/GetCodeItemView(category='BD2')/Set");
            let oBD2Data = await oBD2Context.requestObject();
            this.getView().setModel(new JSONModel(oBD2Data.value), "bd2Model");
            this._aComboBoxList["bd_n2_cd"] = { model: "bd2Model", key: "value", text: "name" };


            let oDtTaskContext = oModel.bindContext("/dt_task_view");
            let oDtTaskData = await oDtTaskContext.requestObject();
            this.getView().setModel(new JSONModel(oDtTaskData.value), "dttaskModel");
            this._aComboBoxList["dgtr_task_cd"] = { model: "dttaskModel", key: "dgtr_task_cd", text: "dgtr_task_nm" };

            let oAccountContext = oModel.bindContext("/account_view");
            let oAccountData = await oAccountContext.requestObject();
            this.getView().setModel(new JSONModel(oAccountData.value), "accountModel");
            this._aComboBoxList["biz_tp_account_cd"] = { model: "accountModel", key: "biz_tp_account_cd", text: "biz_tp_account_nm" };


            let oCustomerContext = oModel.bindContext("/Customer_view");
            let oCustomerData = await oCustomerContext.requestObject();
            this.getView().setModel(new JSONModel(oCustomerData.value), "customerModel");

            const oBinding = this.getOwnerComponent().getModel().bindContext("/project_master_cust_map_view", null, null, null);
            let oRequest = await oBinding.requestObject();


            this.getView().setModel(new JSONModel({
                if_source: ""
            }), "searchModel");


            // 테이블 데이터 바인딩
            setTimeout(() => {
                this.onSearch(this, 'start');

                this.getView().setBusy(false)
            }, 0);

        },

        /**
         * 검색창 검색 이벤트
         * @param {Event} oEvent 
         * @param {String} sFlag search : 검색, refresh : 초기화 
         */
        onSearch: async function (oEvent, sFlag) {
            let oTable = this.byId("projectMapTable");
            oTable.removeAllColumns();
            let aFilters = [];

            // 초기화 시
            if (sFlag === "refresh") {
                await this._setModel();

                MessageToast.show("검색조건이 초기화되었습니다.")
            } else if (sFlag === "search") {
                let oComponentData = this.getView().getModel("searchModel")
                let oSearchData = oComponentData.getData();

                // 프로젝트 번호로 검색
                if (oSearchData.prj_no) {
                    aFilters.push(
                        new Filter({
                            path: "prj_no",
                            operator: FilterOperator.Contains,
                            variable: "prj_no",
                            value1: oSearchData.prj_no,
                            caseSensitive: false,
                        })
                    );
                }

                //프로젝트 명
                if (oSearchData.prj_nm) {
                    aFilters.push(
                        new Filter({
                            path: "prj_nm",
                            operator: FilterOperator.Contains,
                            variable: "prj_nm",
                            value1: oSearchData.prj_nm,
                            caseSensitive: false,
                        })
                    );
                }

                //프로젝트 명
                if (oSearchData.if_source) {
                    if (oSearchData.if_source === "erp") {
                        aFilters.push(
                            new Filter({
                                filters: [
                                    new Filter({
                                        path: "if_source",
                                        operator: FilterOperator.Contains,
                                        variable: "if_source",
                                        value1: oSearchData.if_source,
                                        caseSensitive: false,
                                    }),
                                    new Filter({
                                        path: "if_source",
                                        operator: FilterOperator.Contains,
                                        variable: "if_source",
                                        value1: "promis",
                                        caseSensitive: false,
                                    })
                                ],
                                and: false
                            })
                        );
                    } else {
                        aFilters.push(
                            new Filter({
                                path: "if_source",
                                operator: FilterOperator.Contains,
                                variable: "if_source",
                                value1: oSearchData.if_source,
                                caseSensitive: false,
                            })
                        );

                    }

                }

                MessageToast.show("검색이 완료되었습니다.")
            }

            // 테이블 바인딩
            oTable.bindRows({
                path: "/project_master_cust_map_view",
                filters: aFilters,
                parameters: {
                    $count: true,
                    $$updateGroupId: "projectMaster"
                },
                events: {
                    dataRequested: function () {
                        oTable.setBusy(true);
                    }.bind(this),
                    dataReceived: async function (oEvent) {
                        let oHeaderContext = oEvent.getSource().getHeaderContext();
                        this.byId("projectTitle").setBindingContext(oHeaderContext);

                        const oModel = this.getOwnerComponent().getModel();
                        const oMetaModel = oModel.getMetaModel();
                        await oMetaModel.requestObject("/wideview_view");
                        const oMetadata = oMetaModel.getData();

                        let oMetadataField = oMetadata["ComService.project_master_cust_map_view"];

                        const aKeys = Object.keys(oMetadataField)
                            .filter((sKey) => oMetadataField[sKey]?.$kind === "Property")
                            .map((sKey) => {
                                const oFieldMeta = oMetadataField[sKey];
                                const oFieldAnnotaions = oMetadata["$Annotations"]["ComService.project_master_cust_map_view/" + sKey] || {};
                                return {
                                    key: sKey,
                                    Alignment: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Alignment"] || "Center",
                                    type: oFieldMeta["$Type"],
                                    label: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Label"] || sKey,
                                    sort: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Sort"],
                                    editable: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Editable"] || false,
                                    visible: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Visible"] || false
                                }
                            }).sort((a, b) => a.sort - b.sort)

                        aKeys.forEach((sKey) => {
                            if (!sKey.visible) {
                                return;
                            }
                            if (sKey.type === "Edm.Boolean") {
                                oTable.addColumn(new sap.ui.table.Column({
                                    hAlign: "Center",
                                    label: new sap.m.Label({ text: sKey.label }),
                                    template: new sap.m.CheckBox({
                                        selected: `{${sKey.key}}`,
                                        editable: false,
                                    }),
                                    width: "10rem"
                                }))
                            } else {

                                oTable.addColumn(new sap.ui.table.Column({
                                    label: new sap.m.Label({ 
                                        text: sKey.label, 
                                        textAlign:"Center",
                                        width:"100%"
                                    }),
                                    template: new sap.m.Text({ 
                                        textAlign:sKey.Alignment,
                                        text:`{${sKey.key}}`,
                                        tooltip: `{${sKey.key}}` ,
                                        wrapping:false ,
                                        width:"100%"
                                    }),
                                    width: "10rem"
                                }))
                            }
                        })
                        oTable.setNoData("데이터가 없습니다.");
                        oTable.setBusy(false);
                    }.bind(this),
                },
            });

            let oHorizontalScroll = oTable._getScrollExtension().getHorizontalScrollbar();
            oHorizontalScroll?.scrollTo(0, 0);

            let oScroll = oTable._getScrollExtension().getVerticalScrollbar();
            oScroll?.scrollTo(0, 0);
        },
        /**
         *  Dialog Open
         * @param {Event} oEvent 
         */
        onRegister: async function (oEvent) {
            let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();
            if (!this._registerMapDialog) {
                this._registerMapDialog = await this.loadFragment({
                    id: "registerMap",
                    name: `${sComponentName}.view.fragment.registerMap`,
                    controller: this,
                });

                this.getView().addDependent(this._registerMapDialog);
            }

            this.getView().setModel(new JSONModel({
                prj_nm: "",
                prj_no: "",
                if_source: ""
            }), "searchRegisterModel");

            this.getView().getModel("uiModel").setProperty("/edit", false);
            this._registerMapDialog.open();
            this.onSearchRegister();
        },

        //수정
        onEdit: async function (oEvent) {
            const oTable = this.byId("projectMapTable");

            //체크된 행의 path값 저장
            const aSelectedContexts = oTable.getSelectedIndices().map(iIndex => oTable.getContextByIndex(iIndex));

            //선택된 행 없는경우 리턴
            if (aSelectedContexts.length === 0) {
                MessageToast.show("선택된 항목이 없습니다. ")
                return;
            }

            //fragment 열기
            let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();
            if (!this._registerMapDialog) {
                this._registerMapDialog = await this.loadFragment({
                    id: "registerMap",
                    name: `${sComponentName}.view.fragment.registerMap`,
                    controller: this,
                });

                this.getView().addDependent(this._registerMapDialog);
            }

            //uiModel에서의 수정모드
            this.getView().getModel("uiModel").setProperty("/edit", true);
            this._registerMapDialog.open();

            //선택된 행과 같은 path값을 필터로 설정해서 fragment 의 테이블에 바인딩
            let sRegisterTableId = Fragment.createId("registerMap", "registerTable");
            let oEditTable = this.byId(sRegisterTableId);

            //기존행 제거
            oEditTable.removeAllColumns();


            let aRowFilters = aSelectedContexts.map(ctx => {
                const item = ctx.getObject();

                return new Filter({
                    filters: [
                        new Filter("prj_no", FilterOperator.EQ, item.prj_no),
                        new Filter("if_source", FilterOperator.EQ, item.if_source),
                        new Filter("platform_cstco_cd", FilterOperator.EQ, item.platform_cstco_cd),
                        new Filter("platform_biz_opp_no", FilterOperator.EQ, item.platform_biz_opp_no),
                        new Filter("platform_quote_issue_no", FilterOperator.EQ, item.platform_quote_issue_no),
                        new Filter("platform_quote_target_no", FilterOperator.EQ, item.platform_quote_target_no)
                    ],
                    and: true
                })
            });

            const aFilters = new Filter({
                filters: aRowFilters,
                and: false
            })


            // 테이블 바인딩
            oEditTable.bindRows({
                path: "/project_master_cust_map_view",
                filters: [aFilters],
                parameters: {
                    $count: true,
                    $$updateGroupId: "projectMaster"
                },
                events: {
                    dataRequested: function () {
                        oEditTable.setBusy(true);
                    }.bind(this),
                    dataReceived: async function (oEvent) {
                        let oHeaderContext = oEvent.getSource().getHeaderContext();
                        this.byId("projectTitle").setBindingContext(oHeaderContext);



                        const oModel = this.getOwnerComponent().getModel();
                        const oMetaModel = oModel.getMetaModel();
                        await oMetaModel.requestObject("/wideview_view");
                        const oMetadata = oMetaModel.getData();

                        let oMetadataField = oMetadata["ComService.project_master_cust_map_view"];

                        const aKeys = Object.keys(oMetadataField)
                            .filter((sKey) => oMetadataField[sKey]?.$kind === "Property")
                            .map((sKey) => {
                                const oFieldMeta = oMetadataField[sKey];
                                const oFieldAnnotaions = oMetadata["$Annotations"]["ComService.project_master_cust_map_view/" + sKey] || {};
                                return {
                                    key: sKey,
                                    type: oFieldMeta["$Type"],
                                    precision: oFieldMeta["$Precision"],
                                    scale: oFieldMeta["$Scale"],
                                    maxLength: oFieldMeta["$MaxLength"],
                                    label: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Label"] || sKey,
                                    sort: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Sort"],
                                    editable: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Editable"] || false,
                                    visible: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Visible"]
                                }
                            }).sort((a, b) => a.sort - b.sort)

                        aKeys.forEach((sKey) => {
                            //Annotaions 에서 visible이 false인 경우 컬럼추가 제외
                            if (!sKey.visible) {
                                return;
                            }
                            //Annotaions 에서 수정가능인경우 컬럼 추가방식에 따라 분기 처리 
                            if (sKey.editable) {

                                if (Object.keys(this._aComboBoxList).includes(sKey.key)) {

                                    const sModelModel = this._aComboBoxList[sKey.key].model || "model"
                                    const sModelKey = this._aComboBoxList[sKey.key].key || "model"
                                    const sModelName = this._aComboBoxList[sKey.key].text || "model"
                                    // 콤보박스 세팅
                                    oEditTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.ComboBox({
                                            selectedKey: `{${sKey.key}}`,
                                            showSecondaryValues: true,
                                            items: {
                                                path: `${sModelModel}>/`,
                                                template: new sap.ui.core.ListItem({
                                                    key: `{${sModelModel}>${sModelKey}}`,
                                                    text: `{${sModelModel}>${sModelKey}}`,
                                                    additionalText: `{${sModelModel}>${sModelName}}`
                                                }),
                                                templateShareable: false
                                            },
                                            change: (oEvent) => {
                                                const sSelected = oEvent.getSource().getSelectedKey()
                                                const sName = oEvent.getSource().getSelectedItem().getAdditionalText()
                                                const oCtx = oEvent.getSource().getBindingContext();

                                                if (oCtx) {
                                                    let sProperty = ""
                                                    if (sKey.key === "prj_tp_cd") {
                                                        sProperty = "prj_tp_nm"
                                                    } else if (sKey.key === "dgtr_task_cd") {
                                                        sProperty = "dgtr_task_nm"
                                                    } else if (sKey.key === "biz_tp_account_cd") {
                                                        sProperty = "biz_tp_account_nm"
                                                    } else if (sKey.key === "cls_rsn_tp_cd") {
                                                        sProperty = "cls_rsn_tp_nm"
                                                    }
                                                    oCtx.setProperty(sProperty, sName)
                                                }
                                            }
                                        }),
                                        width: "10rem"
                                    }))



                                } else if (sKey.key === "cstco_cd") {
                                    oEditTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Input({
                                            value: `{${sKey.key}}`,
                                            showValueHelp: true,
                                            valueHelpRequest: async (oEvent) => {
                                                this._custField = oEvent.getSource();
                                                let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();
                                                if (!this._registerCustDialog) {
                                                    this._registerCustDialog = await this.loadFragment({
                                                        id: "registerCust",
                                                        name: `${sComponentName}.view.fragment.registerCust`,
                                                        controller: this,
                                                    });

                                                    this.getView().addDependent(this._registerCustDialog);
                                                }

                                                this.getView().setModel(new JSONModel({
                                                    codeName: "",
                                                }), "searchRegisterCustModel");

                                                this._registerCustDialog.open();
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                } else if (sKey.type === "Edm.Boolean") {
                                    oEditTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.CheckBox({
                                            selected: `{${sKey.key}}`,
                                        }),
                                        width: "10rem"
                                    }))
                                } else if (sKey.type === "Edm.Date") {
                                    oEditTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.DatePicker({
                                            dateValue: `{${sKey.key}}`,
                                            displayFormat: 'yyyy-MM-dd',
                                            liveChange: (oEvent) => {
                                                Modules.fieldCheck(oEvent.getSource())
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                } else {
                                    oEditTable.addColumn(new sap.ui.table.Column({
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Input({ value: `{${sKey.key}}` }),
                                        width: "10rem"
                                    }))
                                }
                            } else {//Annotaions에서 Editable 이 false 경우에는 Text로 컬럼 추가 
                                oEditTable.addColumn(new sap.ui.table.Column({
                                    label: new sap.m.Label({ text: sKey.label }),
                                    template: new sap.m.Text({ text: `{${sKey.key}}` }),
                                    width: "10rem"
                                }))
                            }


                        })
                        oEditTable.setNoData("데이터가 없습니다.");
                        oEditTable.setBusy(false)
                    }.bind(this),
                },
            });

            let oHorizontalScroll = oEditTable._getScrollExtension().getHorizontalScrollbar();
            oHorizontalScroll?.scrollTo(0, 0);

            let oScroll = oEditTable._getScrollExtension().getVerticalScrollbar();
            oScroll?.scrollTo(0, 0);

        },
        //선택된 행 삭제 
        onDelete: async function (oEvent) {
            const oTable = this.byId("projectMapTable");
            const oModel = this.getOwnerComponent().getModel();
            const aSelectedContexts = oTable.getSelectedIndices();

            if (aSelectedContexts.length === 0) {
                MessageToast.show("선택된 항목이 없습니다. ")
                return;
            }

            // 삭제 확인
            let isConfirm = await Modules.messageBoxConfirm('warning', '선택한 내용을 삭제하시겠습니까?', 'ProjectMap 삭제');
            if (!isConfirm) return;

            this.getView().setBusy(true)
            try {
                for (const iIndex of aSelectedContexts) {
                    const oCtx = oTable.getContextByIndex(iIndex);
                    const oData = oCtx.getObject();

                    //선택된 행 key값을 기반으로 path설정
                    const sPath = `/project_master_cust_map(prj_no='${oData.prj_no}',if_source='${oData.if_source}',platform_cstco_cd='${oData.platform_cstco_cd}',platform_biz_opp_no='${oData.platform_biz_opp_no}',platform_quote_issue_no='${oData.platform_quote_issue_no}',platform_quote_target_no='${oData.platform_quote_target_no}')`;

                    const oDeleteCtx = oModel.bindContext(sPath, undefined, {
                        $$updateGroupId: "Delete"
                    });
                    await oDeleteCtx.requestObject();
                    let result = oDeleteCtx.getBoundContext()
                    result.delete();

                    MessageToast.show("삭제가 완료되었습니다.");


                }
                await oModel.submitBatch("Delete");
            } catch (error) {
                console.log(error)
            }




            await this._setModel();
            this.onSearch();
            this.getView().setBusy(false)

        },


        onSearchDialog: function (oEvent, sFlag) {
            const bEdit = this.getView().getModel("uiModel").getProperty("/edit");

            if (bEdit) {
                //this.onSearchEdit(oEvent, sFlag)
            } else {
                this.onSearchRegister(oEvent, sFlag)
            }
        },

        onSearchRegister: async function (oEvent, sFlag) {
            this.oOriginData = {};
            //fragment 에서의 검색창 모델 초기화 
            if (sFlag === "refresh") {
                this.getView().setModel(new JSONModel({
                    prj_nm: "",
                    prj_no: "",
                    if_source: ""
                }), "searchRegisterModel");
            }

            let sRegisterTableId = Fragment.createId("registerMap", "registerTable");
            let oTable = this.byId(sRegisterTableId);
            oTable.removeAllColumns();
            let aFilters = [];

            let oRegisterSearchData = this.getView().getModel("searchRegisterModel").getData();

            // 프로젝트 번호로 검색
            if (oRegisterSearchData.prj_no) {
                aFilters.push(
                    new Filter({
                        path: "prj_no",
                        operator: FilterOperator.Contains,
                        variable: "prj_no",
                        value1: oRegisterSearchData.prj_no,
                        caseSensitive: false,
                    })
                );
            }

            //프로젝트 명
            if (oRegisterSearchData.prj_nm) {
                aFilters.push(
                    new Filter({
                        path: "prj_nm",
                        operator: FilterOperator.Contains,
                        variable: "prj_nm",
                        value1: oRegisterSearchData.prj_nm,
                        caseSensitive: false,
                    })
                );
            }

            //프로젝트 명
            if (oRegisterSearchData.if_source) {
                if (oRegisterSearchData.if_source === "erp") {
                    aFilters.push(
                        new Filter({
                            filters: [
                                new Filter({
                                    path: "if_source",
                                    operator: FilterOperator.Contains,
                                    variable: "if_source",
                                    value1: oRegisterSearchData.if_source,
                                    caseSensitive: false,
                                }),
                                new Filter({
                                    path: "if_source",
                                    operator: FilterOperator.Contains,
                                    variable: "if_source",
                                    value1: "promis",
                                    caseSensitive: false,
                                })
                            ],
                            and: false
                        })
                    );
                } else {
                    aFilters.push(
                        new Filter({
                            path: "if_source",
                            operator: FilterOperator.Contains,
                            variable: "if_source",
                            value1: oRegisterSearchData.if_source,
                            caseSensitive: false,
                        })
                    );

                }
            }



            //현재 project_master_cust_map에 등록되어 있는 부분은 나오지 않게 필터
            const oModel = this.getOwnerComponent().getModel();
            const aExisting = await oModel.bindList("/project_master_cust_map")
                .requestContexts()
                .then(aCtx => aCtx.map(ctx => ctx.getObject()));


            const aKeyPairsFilters = aExisting.map(item => {

                if (item.if_source === "PLATFORM") {
                    return new Filter({
                        filters: [
                            new Filter("prj_no", FilterOperator.NE, item.prj_no),
                            new Filter("if_source", FilterOperator.NE, item.if_source),
                            new Filter("biz_opp_no", FilterOperator.NE, item.platform_biz_opp_no === '' ? null : item.platform_biz_opp_no),
                            new Filter("cstco_cd", FilterOperator.NE, item.platform_cstco_cd === '' ? null : item.platform_cstco_cd),
                            new Filter("quote_issue_no", FilterOperator.NE, item.platform_quote_issue_no === '' ? null : item.platform_quote_issue_no),
                            new Filter("quote_target_no", FilterOperator.NE, item.platform_quote_target_no === '' ? null : item.platform_quote_target_no),
                        ],
                        and: false
                    })
                } else {
                    return new Filter({
                        filters: [
                            new Filter("prj_no", FilterOperator.NE, item.prj_no),
                            new Filter("if_source", FilterOperator.NE, item.if_source),
                        ],
                        and: false
                    })

                }
            })

            const version = await oModel.bindContext('/Version').requestObject();
            let oData = version.value.find((data) => data.tag === 'C')

            aFilters.push(
                new Filter({
                    path: "ver",
                    operator: FilterOperator.EQ,
                    variable: "ver",
                    value1: oData.ver,
                    caseSensitive: false,
                })
            );

            Array.prototype.push.apply(aFilters, aKeyPairsFilters);


            // 테이블 바인딩
            oTable.bindRows({
                path: "/wideview_view",
                model: "pl",
                filters: aFilters,
                parameters: {
                    $count: true,
                    $orderby: "year desc,month desc",
                    $$updateGroupId: "registerMap"
                },
                events: {
                    dataRequested: function () {
                        oTable.setBusy(true);
                    }.bind(this),
                    dataReceived: async function (oEvent) {
                        const oModel = this.getOwnerComponent().getModel("pl");
                        const oMetaModel = oModel.getMetaModel();
                        await oMetaModel.requestObject("/wideview_view");
                        const oMetadata = oMetaModel.getData();
                        let oMetadataField = oMetadata["PL_Service.wideview_view"];
                        const aKeys = Object.keys(oMetadataField)
                            .filter((sKey) => oMetadataField[sKey]?.$kind === "Property")
                            .map((sKey) => {
                                const oFieldMeta = oMetadata["PL_Service.wideview_view"][sKey];
                                const oFieldAnnotaions = oMetadata["$Annotations"]["PL_Service.wideview_view/" + sKey];
                                return {
                                    key: sKey,
                                    type: oFieldMeta["$Type"],
                                    precision: oFieldMeta["$Precision"],
                                    scale: oFieldMeta["$Scale"],
                                    maxLength: oFieldMeta["$MaxLength"],
                                    label: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Label"] || sKey,
                                    sort: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Sort"],
                                    editable: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Editable"] || false,
                                    visible: oFieldAnnotaions["@com.sap.vocabularies.Common.v1.Visible"]
                                }
                            }).sort((a, b) => a.sort - b.sort)


                        //기존 데이터 유지
                        let aPlatForm = ["cstco_cd", "biz_opp_no", "quote_issue_no", "quote_target_no"]
                        let oRows = oTable.getBinding("rows").getContexts().map(ctx => ctx.getObject());


                        oRows.forEach((oRow) => {
                            const sKey = `${oRow["ver"]}_${oRow["year"]}_${oRow["month"]}_${oRow["prj_no"]}`;
                            this.oOriginData[sKey] = {};

                            aPlatForm.forEach((field) => {
                                const sPlatFormField = `platform_${field}`;

                                this.oOriginData[sKey][field] = oRow[field] || ""
                            })
                        })


                        aKeys.forEach((sKey) => {
                            if (!sKey.visible) {
                                return
                            }

                            if (sKey.editable) {
                                if (sKey.key === "cstco_cd") {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Input({
                                            value: `{pl>${sKey.key}}`,
                                            showValueHelp: true,
                                            valueHelpRequest: async (oEvent) => {
                                                this._custField = oEvent.getSource();
                                                let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();
                                                if (!this._registerCustDialog) {
                                                    this._registerCustDialog = await this.loadFragment({
                                                        id: "registerCust",
                                                        name: `${sComponentName}.view.fragment.registerCust`,
                                                        controller: this,
                                                    });

                                                    this.getView().addDependent(this._registerCustDialog);
                                                }

                                                this.getView().setModel(new JSONModel({
                                                    codeName: "",
                                                }), "searchRegisterCustModel");

                                                this._registerCustDialog.open();
                                                //this.onSearchRegisterCust();
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                } else if (Object.keys(this._aComboBoxList).includes(sKey.key)) {

                                    const sModelModel = this._aComboBoxList[sKey.key].model || "model"
                                    const sModelKey = this._aComboBoxList[sKey.key].key || "model"
                                    const sModelName = this._aComboBoxList[sKey.key].text || "model"
                                    // 콤보박스 세팅
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.ComboBox({
                                            selectedKey: `{pl>${sKey.key}}`,
                                            showSecondaryValues: true,
                                            items: {
                                                path: `${sModelModel}>/`,
                                                template: new sap.ui.core.ListItem({
                                                    key: `{${sModelModel}>${sModelKey}}`,
                                                    text: `{${sModelModel}>${sModelKey}}`,
                                                    additionalText: `{${sModelModel}>${sModelName}}`
                                                }),
                                                templateShareable: false
                                            },
                                            change: (oEvent) => {
                                                const sSelected = oEvent.getSource().getSelectedKey()
                                                const sName = oEvent.getSource().getSelectedItem().getAdditionalText()
                                                const oCtx = oEvent.getSource().getBindingContext("pl");

                                                if (oCtx) {
                                                    let sProperty = ""
                                                    if (sKey.key === "prj_tp_cd") {
                                                        sProperty = "prj_tp_nm"
                                                    } else if (sKey.key === "dgtr_task_cd") {
                                                        sProperty = "dgtr_task_nm"
                                                    } else if (sKey.key === "biz_tp_account_cd") {
                                                        sProperty = "biz_tp_account_nm"
                                                    } else if (sKey.key === "cls_rsn_tp_cd") {
                                                        sProperty = "cls_rsn_tp_nm"
                                                    }
                                                    oCtx.setProperty(sProperty, sName)
                                                }
                                            }
                                        }),
                                        width: "10rem"
                                    }))



                                } else if (sKey.type === "Edm.Boolean") {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.CheckBox({
                                            selected: `{pl>${sKey.key}}`,
                                        }),
                                        width: "10rem"
                                    }))
                                } else if (sKey.type === "Edm.Date") {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.DatePicker({
                                            dateValue: `{pl>${sKey.key}}`,
                                            displayFormat: 'yyyy-MM-dd',
                                            liveChange: (oEvent) => {
                                                Modules.fieldCheck(oEvent.getSource())
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                } else if (sKey.type === "Edm.Decimal") {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Input({
                                            textAlign: 'End',
                                            value: {
                                                path: `pl>${sKey.key}`,
                                                type: 'sap.ui.model.odata.type.Decimal',
                                                constraints: { precision: sKey.precision, scale: sKey.scale }
                                            },
                                            liveChange: (oEvent) => {
                                                this.onDecimalChange(oEvent);
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                } else {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Input({
                                            value: `{pl>${sKey.key}}`,
                                            maxLength: sKey.maxLength,
                                            liveChange: (oEvent) => {
                                                this._setPlatformData(oEvent);
                                            }
                                        }),
                                        width: "10rem"
                                    }))
                                }
                            } else {
                                if (sKey.type === "Edm.Boolean") {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.CheckBox({
                                            selected: `{pl>${sKey.key}}`,
                                            editable: sKey.editable
                                        }),
                                        width: "10rem"
                                    }))
                                } else {
                                    oTable.addColumn(new sap.ui.table.Column({
                                        hAlign: "Center",
                                        label: new sap.m.Label({ text: sKey.label }),
                                        template: new sap.m.Text({ text: `{pl>${sKey.key}}` }),
                                        width: "10rem"
                                    }))
                                }
                            }


                        })
                        oTable.setNoData("데이터가 없습니다.");
                        oTable.setBusy(false);

                    }.bind(this),
                },
            });

            let oHorizontalScroll = oTable._getScrollExtension().getHorizontalScrollbar();
            oHorizontalScroll?.scrollTo(0, 0);

            let oScroll = oTable._getScrollExtension().getVerticalScrollbar();
            oScroll?.scrollTo(0, 0);
            this.getView().setBusy(false);

        },

        // 기존 데이터 유지하는 함수
        _setPlatformData: function (oEvent) {
            // let sBindingAttr = oEvent.getSource().isA("sap.m.ComboBox") ? "selectedKey" : "value";
            // let sPath = oEvent.getSource().getBinding(sBindingAttr).getPath()
            // let aPlatForm = ["cstco_cd", "biz_opp_no", "quote_issue_no", "quote_target_no"]
            // if (!aPlatForm.includes(sPath)) return;
            // let oRowData = oEvent.getSource().getBindingContext("pl").getObject();
            // let sLastFieldData = oEvent.getSource().getLastValue();
            // if (!this.oOriginData[`${oRowData["ver"]}_${oRowData["year"]}_${oRowData["month"]}_${oRowData["prj_no"]}`]) {
            //     this.oOriginData[`${oRowData["ver"]}_${oRowData["year"]}_${oRowData["month"]}_${oRowData["prj_no"]}`] = {}
            // }

            // if (!this.oOriginData[`${oRowData["ver"]}_${oRowData["year"]}_${oRowData["month"]}_${oRowData["prj_no"]}`][sPath]) {
            //     this.oOriginData[`${oRowData["ver"]}_${oRowData["year"]}_${oRowData["month"]}_${oRowData["prj_no"]}`][sPath] = sLastFieldData;
            // }
        },
        /**
         * 엑셀 업로드 Dialog 저장 및 취소 이벤트
         * @param {Event} oEvent 
         * @param {String} sFlag 저장, 취소
         */
        onRegisterButton: async function (oEvent, sFlag) {
            if (sFlag === "Edit") {
                MessageBox["information"]("수정하시겠습니까?", {
                    title: "수정",
                    actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                    emphasizedAction: MessageBox.Action.OK,
                    onClose: async function (oAction) {
                        if (oAction === "OK") {
                            this.getView().setBusy(true)
                            let sRegisterTableId = Fragment.createId("registerMap", "registerTable");
                            let oTable = this.byId(sRegisterTableId);

                            let aBindingContexts = oTable.getBinding("rows").getContexts();
                            let aChangedData = []
                            aBindingContexts.forEach((oCtx) => {
                                if (oCtx.hasPendingChanges()) {
                                    let oData = oCtx.getObject();
                                    aChangedData.push(oData)
                                }
                            })

                            const oModel = this.getOwnerComponent().getModel();
                            const oMetaModel = oModel.getMetaModel();
                            await oMetaModel.requestObject("/project_master_cust_map");
                            const oMetadata = oMetaModel.getData();

                            let oMetadataField = oMetadata["ComService.project_master_cust_map"];
                            const aKeys = Object.keys(oMetadataField).filter((sKey) => oMetadataField[sKey]?.$kind === "Property");

                            for (const oData of aChangedData) {
                                let oFiltered = Object.fromEntries(
                                    Object.entries(oData).filter(([key]) => aKeys.includes(key))
                                )
                                oFiltered = {
                                    ...oFiltered,
                                    platform_cstco_cd: oData.cstco_cd || "",
                                    platform_biz_opp_no: oData.biz_opp_no || "",
                                    platform_quote_issue_no: oData.quote_issue_no || "",
                                    platform_quote_target_no: oData.quote_target_no || ""
                                }

                                try {
                                    const sPath = `/project_master_cust_map(prj_no='${oData.prj_no}',if_source='${oData.if_source}',platform_cstco_cd='${oData.platform_cstco_cd}',platform_biz_opp_no='${oData.platform_biz_opp_no}',platform_quote_issue_no='${oData.platform_quote_issue_no}',platform_quote_target_no='${oData.platform_quote_target_no}')`;

                                    const oCtx = oModel.bindContext(sPath, undefined, {
                                        $$updateGroupId: "Update"
                                    })

                                    const oBoundContext = oCtx.getBoundContext();
                                    for (const key in oFiltered) {
                                        if (oFiltered.hasOwnProperty(key)) {
                                            oBoundContext.setProperty(key, oFiltered[key]);
                                        }
                                    }



                                    await oModel.submitBatch("Update")
                                    MessageToast.show("수정에 성공하였습니다.");


                                } catch (err) {
                                    console.log("err ", err)
                                    MessageToast.show("수정에 실패하였습니다.");
                                }

                            }

                        }
                    }.bind(this)

                })

                this._registerMapDialog.close();
                await this._setModel();
                this.getView().setBusy(false)

            }
            if (sFlag === "Save") {
                Modules.messageBoxConfirm("information", "저장하시겠습니까?", "저장").then(async (bCheck) => {
                    if (bCheck) {
                        let sRegisterTableId = Fragment.createId("registerMap", "registerTable");
                        let oTable = this.byId(sRegisterTableId);

                        let aBindingContexts = oTable.getBinding("rows").getContexts();
                        let aChangedData = []
                        aBindingContexts.forEach((oCtx) => {
                            if (oCtx.hasPendingChanges()) {
                                let oData = oCtx.getObject();
                                aChangedData.push(oData)
                            }
                        })

                        const oModel = this.getOwnerComponent().getModel();
                        const oMetaModel = oModel.getMetaModel();
                        await oMetaModel.requestObject("/project_master_cust_map");
                        const oMetadata = oMetaModel.getData();
                        const oBinding = oModel.bindList("/project_master_cust_map");

                        let oMetadataField = oMetadata["ComService.project_master_cust_map"];
                        const aKeys = Object.keys(oMetadataField).filter((sKey) => oMetadataField[sKey]?.$kind === "Property");


                        for (const oData of aChangedData) {
                            let oFiltered = Object.fromEntries(
                                Object.entries(oData).filter(([key]) => aKeys.includes(key))
                            )

                            //if_source 가 PLATFORM 인경우만 기존값 저장 
                            if (oData.if_source === "PLATFORM") {
                                oFiltered = {
                                    ...oFiltered,
                                    platform_cstco_cd: this.oOriginData[`${oData["ver"]}_${oData["year"]}_${oData["month"]}_${oData["prj_no"]}`]?.["cstco_cd"] || oData.cstco_cd || "",
                                    platform_biz_opp_no: this.oOriginData[`${oData["ver"]}_${oData["year"]}_${oData["month"]}_${oData["prj_no"]}`]?.["biz_opp_no"] || oData.biz_opp_no || "",
                                    platform_quote_issue_no: this.oOriginData[`${oData["ver"]}_${oData["year"]}_${oData["month"]}_${oData["prj_no"]}`]?.["quote_issue_no"] || oData.quote_issue_no || "",
                                    platform_quote_target_no: this.oOriginData[`${oData["ver"]}_${oData["year"]}_${oData["month"]}_${oData["prj_no"]}`]?.["quote_target_no"] || oData.quote_target_no || ""
                                }
                            } else {
                                oFiltered = {
                                    ...oFiltered,
                                    platform_cstco_cd: "",
                                    platform_biz_opp_no: "",
                                    platform_quote_issue_no: "",
                                    platform_quote_target_no: "",
                                }
                            }

                            try {

                                const oCtx = oBinding.create(oFiltered);
                                await oCtx.created();
                                MessageToast.show("저장에 성공하였습니다.");

                            } catch (err) {
                                console.log("err ", err)
                                MessageToast.show("저장에 실패하였습니다.");
                            }
                        }
                    }

                    this._registerMapDialog.close();
                    this.onSearch();
                });
            } else if (sFlag === "Close") {
                this.getView().setBusy(false);
                this._registerMapDialog.close();
            }
        },
        onCustSearchDialog: function (oEvent, sFlag) {
            this.onCustSearchRegister(oEvent, sFlag)
        },
        onCustSearchRegister: function (oEvent, sFlag) {
            if (sFlag === "refresh") {
                this.getView().setModel(new JSONModel({
                    codeName: "",
                }), "searchRegisterCustModel");
            }

            let sRegisterTableId = Fragment.createId("registerCust", "registerTable");
            let oTable = this.byId(sRegisterTableId);
            let aFilters = [];

            let oRegisterSearchData = this.getView().getModel("searchRegisterCustModel").getData();

            // 프로젝트 번호로 검색
            if (oRegisterSearchData.codeName) {
                aFilters.push(
                    new Filter({
                        filters: [
                            new Filter({
                                path: "code",
                                operator: FilterOperator.Contains,
                                variable: "code",
                                value1: oRegisterSearchData.codeName,
                                caseSensitive: false,
                            }),
                            new Filter({
                                path: "name",
                                operator: FilterOperator.Contains,
                                variable: "name",
                                value1: oRegisterSearchData.codeName,
                                caseSensitive: false,
                            })
                        ],
                        and: false
                    })
                );
            }
            oTable.bindRows({
                path: "/Customer_view",
                filters: aFilters,
                parameters: {
                    $count: true,
                },
                events: {
                    dataRequested: function () {
                        oTable.setBusy(true);
                        oTable.setNoData(" ");
                    }.bind(this),
                    dataReceived: async function (oEvent) {
                        oTable.setNoData("데이터가 없습니다.");
                        oTable.setBusy(false);
                    }.bind(this),
                },
            });
        },
        onCustRegisterButton: function (oEvent, sFlag) {
            if (sFlag === "Save") {
                let sRegisterTableId = Fragment.createId("registerCust", "registerTable");
                let oTable = this.byId(sRegisterTableId);

                let aSelectedRows = oTable.getSelectedIndices();
                let sCode, sName;
                if (aSelectedRows.length > 0) {
                    let oSelectedData = oTable.getBinding("rows").getContexts(0, Infinity)[aSelectedRows[0]].getObject();
                    sCode = oSelectedData.code;
                    sName = oSelectedData.name;
                    this._custField.setValue(sCode);
                    const aCells = this._custField.getParent().getCells()

                    let oNameField = aCells.find((oCell) => {
                        const oBindingInfo = oCell.getBindingInfo?.("value");
                        return oBindingInfo?.parts?.[0]?.path === "cstco_nm"
                    })

                    if (oNameField?.setValue) {
                        oNameField.setValue(sName);
                    }

                    //this._custField.getParent().getCells()[this._custField.getParent().getCells().findIndex(o => o.getId() === this._custField.getId()) + 1].setValue(sName)
                }
                this._registerCustDialog.close();
            } else if (sFlag === "Close") {
                this._registerCustDialog.close();
            }
        },

        onDecimalChange: async function (oEvent, scale) {
            let oField = oEvent.getSource();
            let sValue = oField.getValue();

            try {
                oField.getBinding("value").getType().parseValue(sValue, 'string');

                let regex = /^(?:\d{1,16}(\.\d{0,2})?)?$/;

                if (!regex.test(sValue)) {
                    oField.setValue(oField.getLastValue());
                    oField.setValueStateText("숫자 형식이 맞지 않습니다.");
                } else {
                    oField.setLastValue(sValue);
                }
            } catch (oError) {
                oField.setValue(oField.getLastValue());
                oField.setValueStateText("숫자를 입력해주세요.");
            }
        },
    });
});