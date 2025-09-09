sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/Sorter",
    "sap/m/RadioButton",
    "sap/ui/core/Fragment",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/CustomData",
    "bix/common/library/control/Modules",
    "sap/m/MessageToast",
], (Controller, Filter, FilterOperator, Sorter, RadioButton, Fragment, JSONModel, CustomData, Modules, MessageToast) => {
    "use strict";

    /**
     * @typedef {sap.ui.base.Event} Event
     * @typedef {sap.m.RadioButton} RadioButton
     */
    return Controller.extend("bix.master.batch.controller.Main", {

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

        /**
         * 배치 관리 페이지로 라우팅했을 때
         */
        onMyRoutePatternMatched: async function () {
            // 초기 모델 설정
            await this._setModel();

            const oRadioButton = this.byId("batchRadioButton");
            oRadioButton.fireSelect()
            this._refreshClosingButtonState();
        },

        /**
         * 초기 모델 설정
         */
        _setModel: async function () {
            // Select 모델
            await this._setRadioButtonModel();
        },

        /**
         *  마감 버튼 상태 변경
         */
        _refreshClosingButtonState: async function () {
            try {
                const aVersionData = await Promise.all([this._loadVersionData()])
                this._updateClosingButtonState(aVersionData[0])
            } catch (error) {
                console.log(error)
            }
        },

        /**
        *  마감 버튼 상태 적용
        */
        _applyClosingButtonState: function ({ text, enabled, visible = true }) {
            const oBtn = this.byId('ExecuteButton');
            if (!oBtn) return;
            oBtn.setText(text);
            oBtn.setEnabled(enabled);
            oBtn.setVisible(visible);
        },

        /**
         * 조건에 따른 마감 버튼 업데이트 
         * @param {*} aVersionData
         */
        _updateClosingButtonState: async function (aVersionData) {

            const oCurrentTagData = this._findTagData(aVersionData, this._TAGS.CURRENT);
            const oPendingTagData = this._findTagData(aVersionData, this._TAGS.PENDING);
            const bAllBatchDetailsUsed = await this._areAllBatchDetailsUsed(oPendingTagData);

            const iCurrentMonth = new Date().getMonth() + 1;
            const CTagMonth = parseInt(oCurrentTagData.month, 10);

            // 조건 :  COMMON_VERSION 의 TAG = 'C' 유무
            if (!oCurrentTagData) {
                return this._applyClosingButtonState({
                    text: "마감 상태 확인 불가",
                    enabled: false
                })
            }

            // 조건 :  COMMON_VERSION 의 TAG = 'C' 의 month 값이 현재 월 보다 작은지 
            if (iCurrentMonth > CTagMonth) {
                // 조건 : COMMON_VERSION 의 TAG = 'P' 유무
                if (!oPendingTagData) {
                    return this._applyClosingButtonState({
                        // text: `${iCurrentMonth}월 마감 수행`,
                        text: "",
                        visible: false
                    })
                }

                // 조건 : Interface_list_view 의 TAG = 'P' 데이터의 모든 success_yn 의 Boolean값
                if (bAllBatchDetailsUsed) {
                    return this._applyClosingButtonState({
                        text: `${iCurrentMonth}월 마감 확정`,
                        enabled: true
                    })
                }

                return this._applyClosingButtonState({
                    text: "마감 진행 중",
                    enabled: false
                })

            }
            // 조건 :  COMMON_VERSION 의 TAG = 'C' 의 month 값이 현재 월과 같은지
            if (iCurrentMonth === CTagMonth) {
                return this._applyClosingButtonState({
                    text: `${iCurrentMonth}월 마감 완료`,
                    enabled: false
                })
            }
        },

        /**
         * @param {*} sTag 
         * @returns {Boolean}
         */
        _findTagData: function (oData, sTag) {
            if (Array.isArray(oData)) {
                return oData.find(item => item.tag === sTag);
            }
            return oData.tag === sTag ? oData : null;;
        },

        /**
         * 모든 자식 노드의 use_yn === true AND 부모 노드의 success_yn === true
         * @param {*} oPendingData /Version 의 tag = P 인 데이터 
         */
        _areAllBatchDetailsUsed: async function (oPendingData) {
            if (!oPendingData) return false
            const sVersion = oPendingData['ver'];
            const oFilter = new Filter('ver', FilterOperator.EQ, sVersion)
            const aData = await this._loadInterfaceData(oFilter);

            return aData.every(oData => {
                oData.success_yn === true && oData.use_yn === true
            })
        },

        /**
         *  마감 수행 버튼 로직 제어를 위한 Version Data 로드
         */
        _loadVersionData: async function () {
            return await this._getData("/Version");
        },

        /**
         *  마감 수행 버튼 로직 제어를 위한 Interface Data 로드
         */
        _loadInterfaceData: async function (aFilter) {
            const oParam = {
                $expand: "batch_detail"
            }
            return await this._getData("/Interface_list_view", oParam, aFilter);
        },

        _getData: async function (sPath, oParam = undefined, aFilter = undefined, aSorter) {
            const oModel = this.getView().getModel();
            const oBinding = await oModel.bindList(sPath, undefined, aSorter, aFilter, oParam).requestContexts();
            const aData = await Promise.all(oBinding.map(oContext => oContext.requestObject()));
            return aData
        },

        /**
         *  라디오 버튼 바인딩 모델 
         */
        _setRadioButtonModel: async function () {
            const oRadioButton = this.byId("batchRadioButton");
            oRadioButton.removeAllButtons();

            const oToday = new Date();
            const iYear = oToday.getFullYear();
            const iMonth = oToday.getMonth();
            const sMonth = ("0" + iMonth).slice(-2)

            const oYearMonthFilter = new Filter({
                filters: [
                    new Filter("year", FilterOperator.EQ, String(iYear)),
                    new Filter("month", FilterOperator.EQ, sMonth),
                    new Filter("tag", FilterOperator.EQ, this._TAGS.PENDING)
                ],
                and: true
            })
            const oTagFilter = new Filter("tag", FilterOperator.EQ, this._TAGS.CURRENT)
            const oSorter = new Sorter("month", false)
            const aFilter = new Filter({
                filters: [oYearMonthFilter, oTagFilter],
                and: false
            })
            const aData = await this._getData("/Version", undefined, aFilter, oSorter)
            const hasP = aData.some(item => item.tag === this._TAGS.PENDING);

            aData.forEach((oItem) => {
                const btn = new RadioButton({
                    text: `${oItem.year}-${oItem.month}`,
                    selected: hasP ? oItem.tag === this._TAGS.PENDING : oItem.tag === this._TAGS.CURRENT
                })

                btn.addCustomData(new CustomData({
                    key: 'tag',
                    value: oItem.tag
                }))
                oRadioButton.addButton(btn)
            })
        },

        /**
         * 카테고리에 따른 테이블 바인딩
         */
        _bindTable: async function () {
            let aFilters = [];
            let aSelectedDate

            const oTable = this.byId("batchTable");
            const oRadioButton = this.byId('batchRadioButton')
            const oSelectedButton = oRadioButton.getSelectedButton();

            if (!oSelectedButton) {
                // 초기 페이지 진입 시 TAG = 'P' 인 값을 선택해서 바인딩
                const aButton = oRadioButton.getButtons();
                aButton.filter((oData) => {
                    oData.getCustomData().filter((oItem) => {
                        if (oItem.getValue() === this._TAGS.PENDING) {
                            aSelectedDate = oData.getText().split("-")
                            return
                        } else {
                            aSelectedDate = oData.getText().split("-")
                            return
                        }
                    })
                })
            } else {
                aSelectedDate = oSelectedButton.getText().split("-");
            }

            const sYear = aSelectedDate[0]
            const sMonth = aSelectedDate[1]

            let filterWithValues = new Filter({
                filters: [
                    new Filter('year', FilterOperator.EQ, sYear),
                    new Filter('month', FilterOperator.EQ, sMonth)
                ],
                and: true
            })

            aFilters.push(filterWithValues);
            const oSorter = new Sorter("sort_order", false) // asc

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

        /**
         *  실패한 상태의 프로시저의 로그값 팝오버 실행
         */
        onOpenPopoverLog: async function (oEvent) {
            const oButton = oEvent.getSource()
            const oContext = oButton.getBindingContext('v2');
            const oData = oContext.getObject();

            //실패한 경우에만 플라그먼트 오픈
            if (!this._pLogDialog) {
                this._pLogDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "bix.master.batch.view.fragment.log",
                    controller: this
                })
                this.getView().addDependent(this._pLogDialog);
            }

            this._pLogDialog.setModel(new JSONModel(oData), "log");
            this._pLogDialog.openBy(oButton);
        },

        /**
         *  마감일 입력 팝오버 실행
         */
        onOpenPopoverExecute: async function (oEvent) {
            const oRows = oEvent.getParameter('row');
            this._oItem = oEvent.getParameters()['item']; // 팝오버에서 함수 사용을 위해 전역변수 저장
            const aCells = oRows.getCells();
            const oButton = aCells[3]

            //실패한 경우에만 플라그먼트 오픈
            if (!this._pExecuteDiaglog) {
                this._pExecuteDiaglog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "bix.master.batch.view.fragment.execute",
                    controller: this
                })
                this.getView().addDependent(this._pExecuteDiaglog);
            }
            this.byId('executeInput').setValue('')
            this.byId('executeInput').setValueState('None');
            this.byId('popoverButton').setEnabled(false);

            this._pExecuteDiaglog.openBy(oButton);
        },

        /**
         * 마감 수행 버튼 클릭 이벤트
         */
        onExecuteClosing: async function () {
            const iCurrentMonth = new Date().getMonth() + 1;
            let bCheck = await Modules.messageBoxConfirm('information', `${iCurrentMonth}월 마감을 진행하시겠습니까?`, '마감 진행');
            if (!bCheck) return
            // v4 function 설정
            let oModel = this.getOwnerComponent().getModel("v4if");
            let oBatchContext = oModel.bindContext(`/execute_account_closing_confirm(...)`);

            // function 실행
            oBatchContext.invoke().then(() => {
                // function 결과 받아오는 방법
                let oData = oBatchContext.getBoundContext().getObject("value");
                if (oData[0].code === 'error') {
                    Modules.messageBox('warning', oData[0].message);
                } else if (oData[0].code === 'ok') {
                    MessageToast.show(oData[0].message);
                }
            })
        },

        /**
         * 단일 배치 실행 버튼 클릭 이벤트
         */
        onExecuteDirect: async function (oEvent) {
            // 선택한 프로시저 정보
            let oItem = this._oItem;
            let oBindingContext = oItem.getBindingContext("v2");
            let oBindingObject = oBindingContext.getObject();
            let sDueData = this.byId('executeInput').getValue();

            // v4 function 설정
            let oModel = this.getOwnerComponent().getModel("v4if");
            let oBatchContext = oModel.bindContext(`/direct_execute_batch(...)`);
            oBatchContext.setParameter("ver", oBindingObject["ver"]);
            oBatchContext.setParameter("job_name", oBindingObject["job_name"]);
            oBatchContext.setParameter("procedure_name", oBindingObject["procedure_name"] || "");
            oBatchContext.setParameter("due_date", sDueData);

            // function 실행
            oBatchContext.invoke().then(() => {
                this._pExecuteDiaglog.close();
                // function 결과 받아오는 방법
                let oData = oBatchContext.getBoundContext().getObject("value");
                if (oData[0].code === 'error') {
                    Modules.messageBox('warning', oData[0].message);
                } else if (oData[0].code === 'ok') {
                    MessageToast.show(oData[0].message);
                }
            })
        },

        /**
         *  단독 실행버튼 팝오버 input LiveChange 유효성 검사
         */
        onLiveChangePopoverInput: function (oEvent) {
            const sValue = oEvent.getParameter('value');
            const oInput = oEvent.getSource();
            const oButton = this.byId('popoverButton');
            // 정규식 정수 1~9로 시작 , 최대 2자리 숫자
            const oRegex = /^[1-9][0-9]{0,1}$/;
            const sOldValue = oInput.getValue();

            if (oRegex.test(sValue)) {
                oInput.setValueState('None');
                oInput.setValueStateText('');
                oButton.setEnabled(true)
            } else if (sValue.length > 2) {
                oInput.setValue(sOldValue.slice(0, -1))
                oButton.setEnabled(true)
            } else if (sValue === '') {
                oButton.setEnabled(false)
            } else {
                oInput.setValueState('Error');
                oInput.setValueStateText('숫자만 입력가능합니다.');
                oInput.setValue(sOldValue.slice(0, -1))
                oButton.setEnabled(false)
            }
        },

        /**
          *  트리테이블 자식 노드의 TreeIcon visible 처리
          */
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
          *  현재 선택된 라디오 버튼의 연월 값 추출
          */
        _extractRadioButtonYearMonth: function () {
            const oRadioButton = this.byId("batchRadioButton");
            const aButtons = oRadioButton.getButtons();
            const oSelectedButton = aButtons.find(oItem => oItem.getSelected() === true)
            return oSelectedButton.getText().split("-")
        },

        /**
         *  팝오버 닫기
         */
        onPopoverClose: function (oEvent, oPopover) {
            if (oPopover === 'execute') {
                this._pExecuteDiaglog.close();
            } else if (oPopover === 'log') {
                this._pLogDialog.close();
            }
        },

        /**
         *  라디오 버튼 select 함수
         */
        onSelectRadioButton: function () {
            this._bindTable();
        },
    });
});