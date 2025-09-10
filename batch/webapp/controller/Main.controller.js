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
    "sap/ui/core/format/DateFormat",
], (Controller, Filter, FilterOperator, Sorter, RadioButton, Fragment, JSONModel, CustomData, Modules, MessageToast, DateFormat) => {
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
            this.getView().setModel(new JSONModel({
                tableVisibleButton: true,  // 테이블 수정 버튼 클릭 제어
                tableEnabledButton: false,  // 테이블 추가 삭제 enable 제어 
                tableSaveButton: false, // 테이블 데이터 변경 시 저장 버튼 enable true
                tableMoveButton: false, // 테이블 최상위로 이동 제어 버튼
                hasError: false,
            }), "uiModel");

            this._setUiSelectModel();

            // Select 모델
            await this._setRadioButtonModel();
        },

        _setUiSelectModel: function () {
            this.getView().setModel(new JSONModel({
                aOptions: [
                    { key: 'now', text: '즉시' },
                    { key: 'monthly', text: '월간' },
                    { key: 'weekly', text: '주간' },
                    { key: 'time', text: '특정 시간' },
                    { key: 'cron', text: 'Cron' },
                ]
            }), 'selectModel');

            this.getView().setModel(new JSONModel({
                textVisible: false,
                select: false,
                timePicker: false,
                dateTimePikcer: false,
                input: false,
                label1: 'XL2 L2 M3 S12',
                label2: 'XL3 L3 M3 S12',
                single: 'XL10 L10 M9 S12',
                double: 'XL4 L4 M4 S12',
                row: 'XL12 L12 M12 S12'
            }), 'uiSelectModel');
        },

        onEdit: function (oEvent) {
            const oTable = this.byId("batchTable");
            //테이블 드래그앤 드랍 객체 설정
            if (oTable) {
                const isSelected = oTable.getSelectedIndices().length > 0;
                this.getView().getModel("uiModel").setProperty("/tableEnabledButton", isSelected);
            };
        },

        onSave: function () {
            const oModel = this._pCreateDialog.getModel("batch1LvModel").getData()
            const oDataModel = this.getOwnerComponent().getModel();
            let oBinding = oDataModel.bindList("/job_schedule", undefined, undefined, undefined, {
                $$updateGroupId: "Create"
            });

            oBinding.create({
                job_name: oModel.job_name,
                job_info: oModel.job_info,
                description: oModel.description,
                period: oModel.period,
                before_step_job_name: oModel.before_step_job_name,
                pattern: oModel.pattern,
                use_yn: oModel.use_yn || false,
            });

            oDataModel.submitBatch('Create').then(() => {
                const bChanges = oDataModel.hasPendingChanges("Create");
                if (!bChanges) {
                    this._onExecuteCreate(oModel);
                    Modules.MessageToast('warning', '데이터 저장에 성공했습니다.');
                } else {
                    Modules.MessageToast('warning', '데이터 저장에 실패했습니다.');
                }
            })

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
                    const month = parseInt(oPendingTagData['month'])
                    return this._applyClosingButtonState({
                        text: `${month}월 마감 확정`,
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

            return aData.every(oData =>
                oData.success_yn === true
            )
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
            const oModel = this.getView().getModel()
            const oBinding = await oModel.bindList("/Interface_list_view", undefined, oSorter, aFilters, {
                $expand: 'batch_detail'
            }).requestContexts();
            const oData = await Promise.all(oBinding.map(ctx => ctx.requestObject()))
            this.getView().setModel(new JSONModel(oData), 'tableModel')
        },

        onOpenEditDialog: async function (oEvent) {
            const oTable = this.byId('batchTalbe')
            const iSelectedIdx = oTable.getSelectedIndex()
            const oCheckRow = oTable.getBinding('rows').getContexts()[iSelectedIdx].getObject();


            if (!this._pEditDialog) {
                this._pEditDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "bix.master.batch.view.fragment.batchEdit",
                    controller: this
                })
                this.getView().addDependent(this._pEditDialog);

            }

            this._pEditDialog.setModel(new JSONModel(oCheckRow), "dialogModel");
            this._pEditDialog.open();
        },

        onOpenBatchDialog: async function (oEvent) {
            if (!this._pCreateDialog) {
                this._pCreateDialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "bix.master.batch.view.fragment.batch",
                    controller: this
                })
                this.getView().addDependent(this._pCreateDialog);

            }

            this._pCreateDialog.setModel(new JSONModel([]), "batch1LvModel");
            this._pCreateDialog.open();
        },

        /**
         *  실패한 상태의 프로시저의 로그값 팝오버 실행
         */
        onOpenPopoverLog: async function (oEvent) {
            const oButton = oEvent.getSource()
            const oContext = oButton.getBindingContext("tableModel");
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
         * 마감 수행 버튼 클릭 이벤트
         */
        onExecuteClosing: async function () {
            const aVersionData = await Promise.all([this._loadVersionData()])
            const oPendingTagData = this._findTagData(aVersionData[0], this._TAGS.PENDING);
            const month = parseInt(oPendingTagData['month'])

            let bCheck = await Modules.messageBoxConfirm('information', `${month}월 마감을 진행하시겠습니까?`, '마감 진행');
            if (!bCheck) return
            // v4 function 설정
            let oModel = this.getOwnerComponent().getModel("v4if");
            let oBatchContext = oModel.bindContext(`/execute_account_closing_confirm(...)`);

            // function 실행
            oBatchContext.invoke().then(() => {
                // function 결과 받아오는 방법
                let oReturn = oBatchContext.getBoundContext().getObject();
                if (oReturn.code === 'error') {
                    Modules.messageBox('warning', oReturn.message);
                } else if (oReturn.code === 'ok') {
                    MessageToast.show(oReturn.message);
                }
            })
        },

        /**
         * 단일 배치 실행 버튼 클릭 이벤트
         */
        onExecuteDirect: async function (oEvent) {
            let jobName;
            const oButton = oEvent.getSource()
            const oContext = oButton.getBindingContext('tableModel');
            const oData = oContext.getObject();
            if (oData['batch_detail'] !== undefined) {
                jobName = oData['job_info']
            } else {
                jobName = oData['batch_title']
            }

            let bCheck = await Modules.messageBoxConfirm('information', `${jobName}의 마감을 실행하시겠습니까?`, '즉시 실행');
            if (!bCheck) return
            // 선택한 프로시저 정보
            let oItem = this._oItem;
            let oBindingContext = oItem.getBindingContext("v2");
            let oBindingObject = oBindingContext.getObject();

            // v4 function 설정
            let oModel = this.getOwnerComponent().getModel("v4if");
            let oBatchContext = oModel.bindContext(`/direct_execute_batch(...)`);
            oBatchContext.setParameter("ver", oBindingObject["ver"]);
            oBatchContext.setParameter("job_name", oBindingObject["job_name"]);
            oBatchContext.setParameter("procedure_name", oBindingObject["procedure_name"] || "");
            oBatchContext.setParameter("due_date", 0);

            // function 실행
            oBatchContext.invoke().then(() => {
                this._pExecuteDiaglog.close();
                // function 결과 받아오는 방법
                let oReturn = oBatchContext.getBoundContext().getObject();
                if (oReturn.code === 'error') {
                    Modules.messageBox('warning', oReturn.message);
                } else if (oReturn.code === 'ok') {
                    MessageToast.show(oReturn.message);
                }
            })
        },
        /**
         * 저장 버튼 클릭 이벤트
         */
        _onExecuteCreate: async function (oData) {

            const oScheduleParam = {}
            // 선택한 프로시저 정보
            const oJobParam = {
                job_name: oData.job_name,
                description: oData.description,
                use_yn: oData.use_yn
            }
            if (oData.period === 'custom') {
                oScheduleParam['type'] = 'one-time';
                oScheduleParam['time'] = 'timeStamp';
            } else {
                oScheduleParam['type'] = 'recurring';
                oScheduleParam['cron'] = 'cron';
            }

            // v4 function 설정
            let oModel = this.getOwnerComponent().getModel("v4if");
            let oBatchContext = oModel.bindContext(`/create_job(...)`);
            oBatchContext.setParameter("job", oJobParam);
            oBatchContext.setParameter("schedule", oScheduleParam);

            // function 실행
            oBatchContext.invoke().then(() => {
                this._pCreateDiaglog.close();
                // function 결과 받아오는 방법
                let oReturn = oBatchContext.getBoundContext().getObject();
                if (oReturn.code === 'error') {
                    Modules.messageBox('warning', oReturn.message);
                } else if (oReturn.code === 'ok') {
                    MessageToast.show(oReturn.message);
                }
            })
        },

        onSelectChange: function (oEvent) {
            const oSelectedItem = oEvent.getParameter('selectedItem')
            const sKey = oSelectedItem.getKey()
            const uiModel = this.getView().getModel("uiSelectModel")

            switch (sKey) {
                case 'monthly':
                    uiModel.setProperty("/select", true)
                    uiModel.setProperty("/timePicker", true)
                    uiModel.setProperty("/textVisible", true)
                    break;
                case 'weekly':
                    uiModel.setProperty("/dateTimePicker", true)
                    uiModel.setProperty("/textVisible", true)
                    break;
                case 'time':
                    uiModel.setProperty("/dateTimePicker", true)
                    uiModel.setProperty("/textVisible", true)
                    break;
                case 'cron':
                    uiModel.setProperty("/input", true)
                    uiModel.setProperty("/textVisible", true)
                    uiModel.setProperty("/grid", true)
                    break;
                case 'now': this._setUiSelectModel();
                    break;
            }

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
            } else if (oPopover === 'Edit') {
                this._pEditDialog.close();
            } else if (oPopover === 'Batch') {
                this._pCreateDialog.close();
            }
        },

        /**
         *  라디오 버튼 select 함수
         */
        onSelectRadioButton: function () {
            this._bindTable();
        },

        formatDateTime: function (sValue) {
            // 값이 없을 때 Return
            if (!sValue) {
                return;
            } else {
                // 연-월-일로 반환
                const oDateInstance = DateFormat.getDateInstance({
                    pattern: "yyyy-MM-dd HH:mm:ss"
                });
                return oDateInstance.format(new Date(sValue));
            }
        },

        _dragStart: function (oEvent) {
            const oTreeTable = this.byId("batchTable");
            const oDragSession = oEvent.getParameter("dragSession");
            const oDraggedRow = oEvent.getParameter("target");
            const iDraggedRowIndex = oDraggedRow.getIndex();
            const aDraggedRowContext = [];
            aDraggedRowContext.push(oTreeTable.getContextByIndex(iDraggedRowIndex));
            oDragSession.setComplexData("hierarchymaintenance", {
                draggedRowContexts: aDraggedRowContext
            });
        },

        _dragEnd: function (oEvent) {
            const oTreeTable = this.byId("batchTable");
            const oModel = oTreeTable.getBinding().getModel();
            const oDragSession = oEvent.getParameter("dragSession");
            const sDropPosition = oEvent.getParameter("dropPosition");
            const oDroppedRow = oDragSession.getDropControl();
            const oDraggedRowContext = oDragSession.getComplexData("hierarchymaintenance").draggedRowContexts // 옮기려는 node context
            const oDroppedRowContext = oTreeTable.getContextByIndex(oDroppedRow.getIndex()); // 옮겨질 위치의 node context

        },

    });
});