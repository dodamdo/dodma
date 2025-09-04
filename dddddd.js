sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "bix/common/library/control/Modules",
    "sap/ui/core/Fragment",
    "sap/ui/model/Sorter"
], (Controller, JSONModel, Filter, FilterOperator, Modules, Fragment, Sorter) => {
    "use strict";

    /**
     * @typedef {sap.ui.base.Event} Event
     * @typedef {sap.ui.table.Table} Table
     * @typedef {sap.m.Button} Button
     * @typedef {sap.ui.model.odata.v4.Context} V4Context
     * @typedef {sap.m.DatePicker} DatePicker
     * @typedef {sap.m.ToggleButton} ToggleButton
     * @typedef {sap.m.HBox} HBox
     */
    return Controller.extend("bix.master.batch.controller.Main", {

        // Constants for button texts to improve maintainability
        _BUTTON_TEXTS: {
            CLOSING_PERFORM: (month) => `${month}월 마감 수행`,
            CLOSING_COMPLETED: (month) => `${month}월 마감 완료`,
            CLOSING_IN_PROGRESS: "마감 진행 중",
            CLOSING_CONFIRM: (month) => `${month}월 마감 확정`
        },
        
        // Constants for tags to avoid magic strings
        _TAGS: {
            CURRENT: "C",
            PENDING: "P"
        },
        /**
         * 초기 메소드
         */
        onInit: function () {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteMain");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },
        updateClosingButtonState: function(oVersionData, oInterfaceListView) {
            const oButton = this.byId("yourClosingButtonId"); // Replace with actual button ID
            const iCurrentMonth = new Date().getMonth() + 1;
            
            // Extract relevant data
            const oCurrentTagData = this._findDataByTag(oVersionData, this._TAGS.CURRENT);
            const bHasPendingTag = this._hasDataByTag(oVersionData, this._TAGS.PENDING);
            const bAllBatchDetailsUsed = this._areAllBatchDetailsUsed(oInterfaceListView);
            
            let sButtonText = "";
            let bButtonEnabled = false;
            let fnOnPress = null;
            
            // Condition 2: Highest priority - If 'P' tag exists, disable and show in progress
            if (bHasPendingTag) {
                sButtonText = this._BUTTON_TEXTS.CLOSING_IN_PROGRESS;
                bButtonEnabled = false;
            } 
            // Condition 3: Check if all batch details are used
            else if (bAllBatchDetailsUsed) {
                // Assuming the month for confirm is from interface_list_view or current; adjust as needed
                const iMonthForConfirm = oInterfaceListView.month || iCurrentMonth; // Fallback to current if not available
                sButtonText = this._BUTTON_TEXTS.CLOSING_CONFIRM(iMonthForConfirm);
                bButtonEnabled = true;
                fnOnPress = this._executeClosingConfirm.bind(this);
            } 
            // Condition 1: Based on 'C' tag month comparison
            else if (oCurrentTagData) {
                const iTagMonth = parseInt(oCurrentTagData.month, 10);
                
                if (iCurrentMonth > iTagMonth) {
                    sButtonText = this._BUTTON_TEXTS.CLOSING_PERFORM(iCurrentMonth);
                    bButtonEnabled = true;
                    fnOnPress = this._executeClosingPerform.bind(this); // Or same as confirm if logic is similar
                } else if (iCurrentMonth === iTagMonth) {
                    sButtonText = this._BUTTON_TEXTS.CLOSING_COMPLETED(iCurrentMonth);
                    bButtonEnabled = false;
                }
            }
            // Default fallback if no conditions match
            else {
                sButtonText = "마감 상태 확인 불가";
                bButtonEnabled = false;
            }
            
            // Apply to button
            oButton.setText(sButtonText);
            oButton.setEnabled(bButtonEnabled);
            if (fnOnPress) {
                oButton.attachPress(fnOnPress);
            } else {
                oButton.detachPress();
            }
        },
        
        /**
         * Helper to find data by tag.
         * @param {Array|Object} oData - Version data (assuming array of entities)
         * @param {string} sTag - Tag to filter by
         * @returns {Object|null} Found data or null
         */
        _findDataByTag: function(oData, sTag) {
            if (Array.isArray(oData)) {
                return oData.find(item => item.tag === sTag) || null;
            }
            return oData.tag === sTag ? oData : null;
        },
        
        /**
         * Helper to check if data with tag exists.
         * @param {Array|Object} oData - Version data
         * @param {string} sTag - Tag to check
         * @returns {boolean}
         */
        _hasDataByTag: function(oData, sTag) {
            if (Array.isArray(oData)) {
                return oData.some(item => item.tag === sTag);
            }
            return oData.tag === sTag;
        },

        /**
         * 배치 관리 페이지로 라우팅했을 때
         */
        onMyRoutePatternMatched: async function () {

            // 초기 모델 설정
            await this._setModel();

            // 첫번째 메뉴 클릭
            setTimeout(() => {
                this.byId("SearchButton").firePress();
            }, 100)

        },

        /**
         * 초기 모델 설정
         */
        _setModel: async function () {
            // Select 모델
            this._setSelectModel();
        },

        _setSelectModel: async function () {
            const oSelect = this.byId('batchSelect');
            const oBinding = oSelect.getBinding('items')

            const oToday = new Date();
            const iYear = oToday.getFullYear();
            const iMonth = oToday.getMonth() + 1;
            const sMonth = ("0" + iMonth).slice(-2)

            const oYearMonthFilter = new Filter({
                filters: [
                    new Filter("year", FilterOperator.EQ, String(iYear)),
                    new Filter("month", FilterOperator.EQ, sMonth)
                ],
                and: true
            })
            const oTagFilter = new Filter("tag", FilterOperator.EQ, "C")

            const aFilter = new Filter({
                filters: [oYearMonthFilter, oTagFilter],
                and: false
            })

            oBinding.filter([aFilter]);

            oBinding.attachEventOnce('dataReceived', () => {
                const oFirstItem = oSelect.getItems()[0];
                if (oFirstItem) {
                    oSelect.setSelectedItem(oFirstItem)
                    const sMonth = oSelect.getSelectedItem().getText().split("-")[1];
                    // this._checkDeadlineButtonEnabled(sMonth);
                }
            })
        },

        _checkDeadlineButtonEnabled: function (month) {
            const oButton = this.byId('ExecuteButton');
            const oToday = new Date();
            const iMonth = oToday.getMonth() + 1;
            const sMonth = ("0" + iMonth).slice(-2)

            const iParamMonth = parseInt(month, 10) + 1
            const paramMonth = String("0" + iParamMonth).slice(-2)

            if (paramMonth === sMonth) {
                oButton.setEnabled(false)
            } else {
                oButton.setEnabled(true)
            }
        },


        /**
         * 성공 여부 Select 변경 이벤트
         */
        onSelectionChange: function (oEvent) {
            oEvent
        },


        /**
         * 카테고리에 따른 테이블 바인딩
         */
        _bindTable: async function () {
            let oSearchModel = this.getView().getModel("searchModel");
            let aFilters = [];
            const oTable = this.byId("batchTable");
            const aSelectedDate = this.byId("batchSelect").getSelectedItem().getText().split("-")
            const sYear = aSelectedDate[0]
            const sMonth = aSelectedDate[1]

            let filterWithValues = new Filter({
                filters: [
                    new Filter('year', FilterOperator.EQ, sYear),
                    new Filter('month', FilterOperator.EQ, sMonth),
                ],
                and: true
            })

            let filterWithNulls = new Filter({
                filters: [
                    new Filter('year', FilterOperator.EQ, null),
                    new Filter('month', FilterOperator.EQ, null),
                ],
                and: true
            })

            aFilters.push(new Filter({
                filters: [filterWithValues, filterWithNulls],
                and: false
            }));
            const oSorter = new Sorter("sort_order", false) // asc

            // /interface_list_view?$expand=batch_detail&$filter=(year eq 2025 and month eq 07 or year eq null and month eq null)
            // 테이블 바인딩

            oTable.bindRows({
                path: "v2>/Interface_list_view",
                parameters: {
                    expand: 'batch_detail',
                    navigation: {
                        'Interface_list_view': 'batch_detail'
                    },
                },
                sorter: [oSorter],
                filters: aFilters,
                events: {
                    dataRequested: function () {
                        oTable.setBusy(true);
                    }.bind(this),
                    dataReceived: function (oEvent) {
                        oTable.setBusy(false);
                    }.bind(this),
                },
            });
         
        },

        onEdit: function () {
            const uiModel = this.getView().getModel('uiModel')
            const bEdit = uiModel.getProperty('/edit')
            uiModel.setProperty('/edit', !bEdit)
        },

        _handleTreeIcons: function () {
            const oTable = this.byId("batchTable");
            const aRows = oTable.getRows();
            aRows.forEach((oRows) => {
                const oContext = oRows.getBindingContext('v2');
                if (oContext) {
                    const oData = oContext.getObject();
                    const $row = oRows.$();
                    if (!oData.batch_detail || oData.batch_detail.length === 0) {
                        $row.find(`.sapUiTableTreeIcon`).css('visibility', 'hidden');
                    } else {
                        $row.find(`.sapUiTableTreeIcon`).css('visibility', 'visible');
                    }
                }
            })
        },

        /**
         * 기간 변경 이벤트
         * @param {Event} oEvent 
         */
        onDateChange: function (oEvent) {
            // 선택한 연도
            let dValue = /** @type {DatePicker} */ (oEvent.getSource()).getDateValue();
            let sYear = dValue.getFullYear();

            // version에 선택한 연도의 버전만 조회되도록 변경
            this.byId("version").getBinding("items").filter(
                new Filter("ver", FilterOperator.Contains, sYear),
            )

            // version 값 비우기
            this.byId("version").setValue(null);
        },

        /**
         * 상단 카테고리 토글버튼 클릭 이벤트
         * @param {Event} oEvent 
         */
        onSearch: async function (oEvent, sFlag) {
            // const oPressButton = /** @type {ToggleButton} */ (oEvent.getSource());

            // // 선택된 연도(초기는 현재 연도)에 대한 버전만 보이도록 필터링
            // let sYear = this.byId("datePicker").getDateValue()?.getFullYear() || new Date().getFullYear();
            // this.byId("version").getBinding("items").filter(
            //     new Filter("ver", FilterOperator.Contains, sYear),
            // )

            // let oModel = this.getOwnerComponent().getModel();
            // let oVerContext = oModel.bindContext("/interface_log_view", null, {
            //     $filter: `not contains(ver, 'TEST') and contains(ver, '${sYear}')`,
            //     $apply: "groupby((ver))",
            //     $orderby: 'ver desc',
            // });

            // // verModel 업데이트
            // let oVerData = await oVerContext.requestObject();
            // this.getView().getModel("verModel").setData(oVerData.value);

            // // 테이블 행 선택 해제
            // let oTable = this.byId("batchTable");
            // oTable.clearSelection();

            // // searchModel 설정
            // const verProperty = this.getView().getModel("searchModel").getProperty("/ver");
            // const sSelectedKey = this.byId("version").getSelectedKey()

            // if (!verProperty) {
            //     this.getView().getModel("searchModel").setProperty("/ver", oVerData.value?.[0].ver);    // 첫 번째 항목 고정
            // } else {
            //     this.getView().getModel("searchModel").setProperty("/ver", sSelectedKey);
            // }

            // this.getView().getModel("searchModel").setProperty("/category", sFlag);
            // this.getView().getModel("searchModel").setProperty("/selectedIndices", false);
            // this.getView().getModel("searchModel").setProperty("/success_yn", "all");

            // 테이블 바인딩 실행
            this._bindTable();
        },


        /**
         * 확인 버튼 클릭 이벤트
         * @param {Event} oEvent 
         */
        onConfirm: function (oEvent) {
            // interface_chek에 confirm_yn을 true로 post
            let oButton = /** @type {Button} */ (oEvent.getSource());
            let oBindingContext = /** @type {V4Context} */ (oButton.getBindingContext());
            let oBindingObject = oBindingContext.getObject();

            // 데이터 생성
            let oModel = this.getOwnerComponent().getModel();
            let oBinding = oModel.bindList("/interface_check", null, null, null, {
                $$updateGroupId: "confirm"
            });

            // Post할 컨텍스트
            oBinding.create({
                ver: oBindingObject["ver"],
                uuid: oBindingObject["uuid"],
                if_step: oBindingObject["if_step"],
                source: oBindingObject["source"],
                table_name: oBindingObject["table_name"],
                confirm_yn: true,
            })

            oModel.submitBatch("confirm").then((oEvent) => {
                oModel.refresh();
            }
            )
        },

        /**
         * 테이블 행 선택 이벤트
         * @param {Event} oEvent 
         */
        onRowSelectionChange: function (oEvent) {
            let oTable = /** @type {Table} */ (oEvent.getSource());
            let aSelectedIndices = oTable.getSelectedIndices();


            // 테이블 행 선택이 1개 이상일 때 테이블 툴바 버튼 활성화
            let oSelectModel = this.getView().getModel("searchModel");
            oSelectModel.setProperty("/selectedIndices", (aSelectedIndices.length > 0));
        },

        checkLog: async function (oEvent) {
            //마지막 선택된 인덱스 
            const oButton = oEvent.getSource()
            const oContext = oButton.getBindingContext('v2');
            const oData = oContext.getObject();


            //실패한 경우에만 플라그먼트 오픈
            if (!oData.success_yn) {
                if (!this._pLogDialog) {
                    this._pLogDialog = await Fragment.load({
                        id: this.getView().getId(),
                        name: "bix.master.batch.view.fragment.log",
                        controller: this
                    })
                    this.getView().addDependent(this._pLogDialog);

                }

                this._pLogDialog.setModel(new JSONModel(oData), "log");
                this._pLogDialog.open();
            }


        },


        isLogVisible: function (log) {
            return log != null;
        },

        onLogDialogClose: function () {
            this._pLogDialog.close();
        },

        /**
         * 신규 배치 실행 버튼 클릭 이벤트
         */
        onExecuteNewBatch: async function () {
            let oSearchModel = this.getView().getModel("searchModel");
            let sCategory = oSearchModel.getProperty("/category");

            let oIfModel = this.getOwnerComponent().getModel("if");
            // let oModel = this.getOwnerComponent().getModel();

            let sFunctionName;
            if (sCategory === "month") {
                sFunctionName = "execute_batch";
            } else if (sCategory === "week") {
                sFunctionName = "execute_pipeline_batch";
            }

            await new Promise((resolve, reject) => {
                oIfModel.callFunction(`/${sFunctionName}`, {
                    method: "GET",
                    // urlParameters: {
                    //     ver: true,
                    // },
                    success: function (oResult) {
                        console.log(oResult);
                        resolve();
                    },
                    error: function (oError) {
                        console.error(oError);
                        reject();
                    }
                })
            })
        },

        /**
         * 신규 배치 실행 버튼 클릭 이벤트
         */
        onExecuteReBatch: async function (oEvent) {
            let oTable = this.byId("batchTable");
            let aSelectedIndices = oTable.getSelectedIndices();
            let oIfModel = this.getOwnerComponent().getModel("v4if");
            let oV2Model = this.getOwnerComponent().getModel("v2");

            // 요청 모아서 보내기
            let aBatchList = [];
            aSelectedIndices.forEach(async (index) => {
                let oContext = oTable.getContextByIndex(index);
                let oBindingObject = oContext.getObject();

                // 같은 데이터가 이미 존재하는지 확인
                let isCheck = aBatchList.find(oData => {
                    return oData.if_step === oBindingObject.if_step
                        && oData.source === oBindingObject.source
                        && oData.table_name === oBindingObject.table_name;
                });

                // 같은 데이터가 없을 때만 push
                if (!isCheck) {
                    aBatchList.push({
                        if_step: oBindingObject.if_step,
                        source: oBindingObject.source,
                        table_name: oBindingObject.table_name,
                    })
                }
            });


            return

            // ajax 로 batch_list 를 post 전송
            $.ajax({
                url: "/odata/v4/interface/execute_batch_renew",
                method: "POST",
                contentType: "application/json",
                data: JSON.stringify({
                    batch_list: aBatchList
                }),
                success: function (data) {
                    console.log("success", data)
                },
                error: function (xhr, status, error) {
                    console.log("에러 ", status, xhr)
                }
            })


            // const oBinding =  oIfModel.bindContext(`/execute_batch_renew(...)`);
            // oBinding.setParameter("batch_list",aBatchList);
            // await oBinding.execute();






            // new Promise((resolve, reject) => {
            //     let oContext = oIfModel.bindContext(`/execute_batch_renew`, null, {
            //         parameters: {
            //             batch_list: aBatchList
            //         }
            //     });
            //     // oContext.invoke();
            //     oContext.execute();
            // })
        },
    });
});
