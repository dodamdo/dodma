
sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/customDialog/OrgSingleSelect",
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "bix/common/library/control/Modules",
    "sap/m/MessageBox",
    "sap/ui/core/library",
], (BaseController, JSONModel, OrgSingleSelect, MessageToast, Filter, FilterOperator, Module, MessageBox, coreLib) => {
    "use strict";

    return BaseController.extend("bix.master.delexpense.controller.App", {
        _aPropertyList: [],
        onInit() {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteDelExpense");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },

        onMyRoutePatternMatched: function () {
            this.byId("addTargetTable").setBusy(true);

            this._setModel(); //초기 모델 셋팅
        },

        /**
         * GL 계정 셋팅
         * 검색창 모델
         */
        _setModel: async function () {
            this.getView().setModel(new JSONModel(), "searchModel"); // 검색 초기모델
            this.getView().setModel(new JSONModel({ edit: false, able: true, deleteSet: false, deleteAble: true, deleteRowAble: false, excelExport: false }), "UiModel"); // Ui 초기모델                      
            await this._cmCodeSetting(); // gl계정 Setting
            await this._dateSetting(); // 날짜 제한 셋팅


            // 카테고리 데이터 모델 설정 (여러번 호출해 로드가 많아서 JSONModel로 변경)
            let oModel = this.getOwnerComponent().getModel("cm");
            let oOrgContext = oModel.bindContext("/org");
            let oOrgData = await oOrgContext.requestObject();
            this.getView().setModel(new JSONModel(oOrgData.value), "orgModel");


            this._tableSetting();


        },

        onSearch: async function () {
            //수정중일경우 검색할시
            let bEditFlag = this.getView().getModel("UiModel").getProperty("/edit")
            if (bEditFlag) {
                let bConfirm = await Module.messageBoxConfirm('warning', '작성된 내용은 저장되지 않습니다. 검색하시겠습니까?', '검색');
                if (!bConfirm) return;
            }

            //glAccount 빈칸일때 검색할시
            let aSelectGL = this.byId("GlSelect").getSelectedKeys();
            if (aSelectGL.length === 0) {
                MessageToast.show("선택된 GL 계정이 \n 없습니다.");
                return;
            }

            // 마감년월 없을시 
            if (!this.byId("searchMonthYear").isValidValue() || !this.byId("searchMonthYear").getDateValue()) {
                MessageToast.show("마감년월이 알맞지 않습니다");
                return;
            }
            await this._Search()
            MessageToast.show("검색이 완료되었습니다.");


        },

        // 검색기능
        _Search: async function () {
            await this._tableSetting();
            this.getView().getModel("UiModel").setProperty("/acceptYMTable", this.getView().getModel("searchModel").getProperty("/yearMonth"));
            this.getView().getModel("UiModel").setProperty("/edit", false) //수정 불가하게 변경
            this.getView().getModel("UiModel").setProperty("/deleteSet", false) //삭제 불가하게 변경
            let oTable = this.byId("addTargetTable")
            oTable.setSelectionMode("None") // 선택 모드 해제
            this.getView().getModel("UiModel").setProperty("/saveAble", true)


        },
        // 테이블 데이터 연결
        _tableSetting: async function () {
            this.byId("addTargetTable").setBusy(true);
            this.byId("addTargetTable").setFirstVisibleRow(0); //첫 행으로 움직임
            let aTableData = await this._tableDataRequest();
            aTableData.forEach(oTableData => {
                oTableData.state = "None"
                for (let i = 1; i < 13; i++) {
                    Object(oTableData)[`co_m${i}_amt_base`] = Module.valueFormat('delExpense', Object(oTableData)[`co_m${i}_amt`])
                    Object(oTableData)[`co_m${i}_amt`] = Module.valueFormat('delExpense', Object(oTableData)[`co_m${i}_amt`])
                }
            })

            this.getView().getModel("searchModel").setProperty("/count", aTableData.length);
            this.getView().setModel(new JSONModel(aTableData), "expenseCoModel");
            this.byId("addTargetTable").setBusy(false);
        },
        // 테이블용 데이터 요청
        _tableDataRequest: async function () {
            // Filter 종합
            let totalFilter = [];

            // gl 계정 필터
            let aSelectGL = this.byId("GlSelect").getSelectedKeys();
            let aGLFilter = [];
            aSelectGL.forEach((sSelectGL) => {
                aGLFilter.push(new Filter("gl_account", FilterOperator.EQ, sSelectGL))
            })

            let GLFilter = new Filter({
                filters: aGLFilter,
                and: false
            })

            totalFilter.push(GLFilter);

            // search Model data 가져오기
            let oSearchData = this.getView().getModel("searchModel").getData();


            //ccorg_cd Filter
            let ccorgFilter;
            if (oSearchData.orgId) {
                ccorgFilter = new Filter("ccorg_cd", FilterOperator.Contains, oSearchData.orgId)
                totalFilter.push(ccorgFilter)
            }


            //마감년월 Filter
            let dateFilter;
            if (oSearchData.yearMonth) {
                dateFilter = new Filter({
                    filters: [
                        new Filter("year", FilterOperator.EQ, `${oSearchData.yearMonth.getFullYear()}`),
                        new Filter("month", FilterOperator.EQ, `${String(oSearchData.yearMonth.getMonth() + 1).padStart(2, "0")}`),
                    ],
                    and: true
                })

                totalFilter.push(dateFilter)
            }



            let andFilter = new Filter({
                filters: totalFilter,
                and: true
            })

            let aSorters = [
                new sap.ui.model.Sorter('gl_account', false),
                new sap.ui.model.Sorter('ccorg_cd', false),
            ]

            let aTableData = await this._getData("sga", "/if_expense_co", andFilter, aSorters)

            let oUiModel = this.getView().getModel("UiModel");

            if (oSearchData.yearMonth.getFullYear() === oUiModel.getData().thisYear && oSearchData.yearMonth.getMonth() + 1 === oUiModel.getData().thisMonth || oSearchData.yearMonth.getFullYear() === oUiModel.getData().thisYear && oSearchData.yearMonth.getMonth() + 1 === oUiModel.getData().nextMonth) {
                oUiModel.setProperty("/able", true)
            } else {
                oUiModel.setProperty("/able", false)
            }

            return aTableData
        },
        /**
         * commonCode - exp_co_gl_account
         */
        _cmCodeSetting: async function () {
            let aCodeSetting = await this._getData("cm", "/code_item_view(\'exp_co_gl_account\')/Set")
            let aGlModel = [];
            let initData = [];
            aCodeSetting.forEach((oCode) => {
                let oCodeData = {
                    name: oCode.name,
                    value: oCode.value
                }

                aGlModel.push(oCodeData)
                initData.push(oCode.name)
            })

            this.getView().setModel(new JSONModel(aGlModel), "GLModel") //멀티콤보 박스 모델 설정
            let oMultiComboBox = this.byId("GlSelect")
            oMultiComboBox.setSelectedKeys(initData) //전체 선택
            oMultiComboBox.addEventDelegate({
                onkeydown: function (oEvent) {
                    oEvent.preventDefault();
                }
            })


        },

        // _tokenizerUpdate: function(){
        //     let aSelect = this.byId("GlSelect").getSelectedKeys();
        //     this.getView().setModel(new JSONModel(aSelect), "GLModel2") //tokenizer
        // }, 

        // onTokenizerUpdate: function(){
        //     this._tokenizerUpdate();
        // },

        /**
         * tag : c의 날짜 갖고오기
         */
        _dateSetting: async function () {
            let aDateData = await this._getData("cm", "/Version") // cm Model path Version
            let oFindData = aDateData.find((oDate) => oDate.tag === 'C')

            let dMaxDate = new Date(oFindData.year, oFindData.month) // 데이터 해당 연의 월 + 1
            let dMinDate = new Date(oFindData.year - 1, 0) // 데이터 전년도의 1월

            this.byId("searchMonthYear").setMaxDate(dMaxDate)
            this.byId("searchMonthYear").setMinDate(dMinDate)
            this.getView().getModel("searchModel").setProperty("/ver", oFindData.ver)
            this.getView().getModel("searchModel").setProperty("/yearMonth", new Date(oFindData.year, oFindData.month - 1))
            this.getView().getModel("UiModel").setProperty("/acceptYMTable", new Date(oFindData.year, oFindData.month - 1))
            this.getView().getModel("UiModel").setProperty("/thisMonth", new Date(dMaxDate.getFullYear(), dMaxDate.getMonth() - 1).getMonth() + 1)
            this.getView().getModel("UiModel").setProperty("/nextMonth", new Date(dMaxDate.getFullYear(), dMaxDate.getMonth()).getMonth() + 1)
            this.getView().getModel("UiModel").setProperty("/thisYear", dMaxDate.getFullYear())

            // // let aExcelList = []
            // let dStartDate = new Date(oFindData.year - 1, 12 - 1)
            // while(dStartDate <= dMaxDate){
            //     let year = dStartDate.getFullYear();
            //     let month  = dStartDate.getMonth() +1;
            //     // aExcelList.push({date:year+"년 "+month + "월" , year:year, month:month});

            //     dStartDate.setMonth(dStartDate.getMonth()+1);
            // }



        },


        /**
         * 데이터 불러오기
         * @param {String} sUrl 
         * @returns 
         */
        _getData: async function (sModel, sUrl, filter, sorter) {
            let oModel = this.getOwnerComponent().getModel(sModel); //manifest의 모델 바인딩
            let aContexts = await oModel.bindList(sUrl, null, sorter, filter).requestContexts(0, 1000);
            let aData = await Promise.all(aContexts.map(oContext => oContext.requestObject())); // 요청한 데이터 배열 데이터로 변환
            return aData;
        },

        /**
         * 매출조직명 Dialog Open
         * @param {Event} oEvent 
         * @param {String} sFlag
         */
        onOrgSingleSelectDialogOpen: async function (oEvent, sFlag) {
            //해당 칸에 바인딩되어있는 데이터를 fragment에 전달하기 위한 source
            let oSource = oEvent.getSource();
            // fragment setting
            this._oOrgSingleSelectDialog = new OrgSingleSelect({
                fragmentController: this,
                bindingSource: oSource,
            });

            // fragment open
            this._oOrgSingleSelectDialog.open();
        },

        onOpenExcelExport: async function () {
            let aDateData = await this._getData("cm", "/Version") // cm Model path Version
            let oFindData = aDateData.find((oDate) => oDate.tag === 'C')
            let aExcelList = await this._getData("sga", `/get_if_expense_co(year='${oFindData.year}',month='${oFindData.month}')`)
            this.getView().setModel(new JSONModel(aExcelList), "excelList")
            if (!this._excelDownloadDialog) {
                let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();

                await this.loadFragment({
                    id: "excelDownloadDialog",
                    name: `${sComponentName}.view.fragment.ExcelExportSelect`,
                    controller: this,
                }).then(function (oDialog) {
                    this._excelDownloadDialog = oDialog;

                }.bind(this));
            }

            this.byId("addTargetTable").setFirstVisibleRow(0); //첫 행으로 움직임
            //선택 초기화
            let aDownloadTable = this._excelDownloadDialog.getControlsByFieldGroupId("downloadTable").filter(oControl => oControl.isA("sap.ui.table.Table"))
            aDownloadTable.forEach((oTabInTable) => { oTabInTable.clearSelection(); })
            //버튼 초기화
            this.getView().getModel("UiModel").setProperty("/excelExport", false)

            this._excelDownloadDialog.open();
        },

        onExcelDownloadDialogButton: async function (oEvent, sFlag) {
            if (sFlag === "Export") {
                this._excelExport();
            } else if (sFlag === "Close") {
                this._excelDownloadDialog.close();
            }
        },

        /**
         * 엑셀 Export
         */
        _excelExport: async function () {

            let aSelectedTable = this._excelDownloadDialog.getControlsByFieldGroupId("downloadTable").filter(oControl => oControl.isA("sap.ui.table.Table"))[0].getSelectedIndices()
            let aList = this.getView().getModel("excelList").getData()

            let aTableData = [];
            let aYear = [];
            let aMonth = [];


            for (const oSelected of aSelectedTable) {
                let oData = aList[oSelected]
                aTableData = aTableData.concat(oData.value)

                aYear.push(oData.year)
                aMonth.push(oData.month)
            }

            let sFileName;
            // 파일명 이름 제조

            for (let i = 0; i < aMonth.length; i++) {
                if (i === 0) {
                    sFileName = aYear[i] + '년 ' + aMonth[i] + '월'
                } else {
                    let sAddName
                    if (aYear[i - 1] === aYear[i]) {
                        sAddName = ", " + aMonth[i] + '월'
                    } else {
                        sAddName = ", " + aYear[i] + '년 ' + aMonth[i] + '월'
                    }
                    sFileName += sAddName
                }
            }

            let workbook = new ExcelJS.Workbook();
            let worksheet = workbook.addWorksheet("sheet");

            let aBindingModel = aTableData
            // 헤더 추가
            let aColumns = ['회계연도', '마감월', 'Cost Center', '계정코드', '1월 위임 비용', '2월 위임 비용', '3월 위임 비용', '4월 위임 비용', '5월 위임 비용', '6월 위임 비용', '7월 위임 비용', '8월 위임 비용', '9월 위임 비용', '10월 위임 비용', '11월 위임 비용', '12월 위임 비용']
            let aBindingKeys = ['year', 'month', 'ccorg_cd', 'gl_account', 'co_m1_amt', 'co_m2_amt', 'co_m3_amt', 'co_m4_amt', 'co_m5_amt', 'co_m6_amt', 'co_m7_amt', 'co_m8_amt', 'co_m9_amt', 'co_m10_amt', 'co_m11_amt', 'co_m12_amt']
            let aWidth = [8.6, 8.6, 14.9, 14.9, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18, 18]

            let aHeader = [];
            for (let i = 0; i < aColumns.length; i++) {
                let oColumn = {
                    header: aColumns[i],
                    key: aBindingKeys[i],
                    width: aWidth[i]
                }
                aHeader.push(oColumn)
            }
            worksheet.columns = aHeader;

            aBindingModel.forEach(function (oContext) {
                let oExcelRow = [];
                //내용 추가
                aBindingKeys.forEach((sBindingKeys) => {
                    if (sBindingKeys === 'ver' || sBindingKeys === 'flag') {
                        return;
                    }
                    if (sBindingKeys.includes("amt")) {
                        oExcelRow.push(Number(oContext[sBindingKeys]))
                    } else {
                        if (sBindingKeys === "month") {
                            oExcelRow.push(oContext[sBindingKeys].padStart(2, '0'))
                        } else {
                            oExcelRow.push(oContext[sBindingKeys])
                        }

                    }

                })
                worksheet.addRow(oExcelRow);
            }.bind(this));
            //정렬 맞추기
            // 숫자에서 문자 변환
            function numberToColumn(n) {
                let s = '';
                while (n > 0) {
                    let m = (n - 1) % 26
                    s = String.fromCharCode(65 + m) + s;
                    n = Math.floor(((n - 1) / 26));
                }
                return s;
            }
            // A~F 가운데 정렬 1~6
            // G~R 뒤에 붙이기 6~마지막
            for (let i = 1; i < aHeader.length + 1; i++) {
                if (i < 5) {
                    worksheet.getColumn(numberToColumn(i)).eachCell(cell => {
                        cell.alignment = { horizontal: 'center', vertical: 'middle' }
                    })
                } else {
                    worksheet.getColumn(numberToColumn(i)).eachCell(cell => {
                        cell.alignment = { horizontal: 'right', vertical: 'middle' }
                    })
                    worksheet.getColumn(numberToColumn(i)).numFmt = `#,##0;-#,##0`;
                }

            }
            // 헤더 가운데 정렬
            worksheet.getRow('1').eachCell(cell => {
                cell.alignment = { horizontal: 'center', vertical: 'middle' }
            })

            let oModelData = this.getView().getModel("UiModel").getData();


            workbook.xlsx.writeBuffer().then((buffer) => {
                let blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
                let link = document.createElement("a");
                link.href = URL.createObjectURL(blob);
                link.download = `위임성비용_${sFileName}.xlsx`;
                link.click();
            });

            this._excelDownloadDialog.close();


        },

        /**
         * 엑셀 Import
         * @param {Event} oEvent 
         */
        onExcelImport: function (oEvent) {
            let aFile = oEvent.getParameters()["files"];
            let oFile = aFile && aFile[0];

            if (oFile && window.FileReader) {
                var reader = new FileReader();

                reader.onload = function (oEvent) {
                    var data = new Uint8Array(oEvent.target.result);
                    var workbook = XLSX.read(data, { type: 'array' });

                    // 헤더컬럼 이름 비교 형식체크
                    // 워크북의 시트중에 첫번째 시트 불러오기
                    let aHeaderKey = Object.keys(workbook.Sheets[Object.keys(workbook.Sheets)[0]]).filter((sKey) => !sKey.startsWith("!") && sKey.replace(/[^0-9]/g, "") === "1");

                    let aAlpha = aHeaderKey.map((oHeader) => oHeader.replace(/[^A-Z]/g, ""));
                    let aCalAlpha = this._generateExcelColumns(aAlpha.length);

                    let aHeaderName = aHeaderKey.map((sKey) => workbook.Sheets[Object.keys(workbook.Sheets)[0]][sKey]["v"].trim());
                    let aColumns = ['회계연도', '마감월', 'Cost Center', '계정코드', '1월 위임 비용', '2월 위임 비용', '3월 위임 비용', '4월 위임 비용', '5월 위임 비용', '6월 위임 비용', '7월 위임 비용', '8월 위임 비용', '9월 위임 비용', '10월 위임 비용', '11월 위임 비용', '12월 위임 비용']
                    if ((JSON.stringify(aAlpha) !== JSON.stringify(aCalAlpha)) || (JSON.stringify(aHeaderName) !== JSON.stringify(aColumns))) {
                        MessageBox.error("데이터의 형식이 맞지 않습니다.", {
                            title: "엑셀 형식 오류"
                        });
                        return;
                    }

                    workbook.SheetNames.forEach(async function (sheetName) {

                        let aExcelData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
                            header: ['year', 'month', 'ccorg_cd', 'gl_account', 'co_m1_amt', 'co_m2_amt', 'co_m3_amt', 'co_m4_amt', 'co_m5_amt', 'co_m6_amt', 'co_m7_amt', 'co_m8_amt', 'co_m9_amt', 'co_m10_amt', 'co_m11_amt', 'co_m12_amt'],
                            range: 1
                        });

                        // 비교 기준용 데이터 
                        let aBaseData = await this._tableDataRequest();
                        let aNewData = [];
                        let aChangeData = [];

                        // 데이터 유효성 검증
                        let flag = true;

                        // 데이터 업데이트
                        let dSearchDate = this.getView().getModel("searchModel").getProperty("/yearMonth");

                        // 코스트센터 코드 해당 데이터 있는지 여부 조회용 데이터
                        let aOrgData = this.getView().getModel("orgModel").getData()

                        //데이터 가공
                        for (let oExcelData of aExcelData) {
                            //엑셀 데이터에 적용된 포멧터 해제
                            for (let i = 1; i < 13; i++) {
                                // 데이터가 0값일 경우에 처리('-' '' null, undefiend 상태 존재 가능 그 상황에서 음수 상황도 체크해야함)
                                let bZeroFlag = false;
                                if (Object(oExcelData)[`co_m${i}_amt`] === undefined || Object(oExcelData)[`co_m${i}_amt`] === null || Object(oExcelData)[`co_m${i}_amt`] === '') { bZeroFlag = true; } else if (Object(oExcelData)[`co_m${i}_amt`].includes('-')) { // - 상태로 들어오나 음수는 제외
                                    if (Object(oExcelData)[`co_m${i}_amt`].split('-')[1] === ' ') {
                                        bZeroFlag = true
                                    }
                                }
                                if (bZeroFlag) { Object(oExcelData)[`co_m${i}_amt`] = "0.00" }

                                // 받아간 형식에 채워넣었을때 형식 변경
                                Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`].replace("₩", "")
                                Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`].replace("\\", "")
                                Object(oExcelData)[`co_m${i}_amt`] = String(Object(oExcelData)[`co_m${i}_amt`]).replaceAll(",", "");
                                Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`].replaceAll(' ', '') //빈칸 제거 

                                //형식 받아간것에 -형식
                                Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`].replaceAll('(', '-')
                                Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`].replaceAll(')', '')

                                // 숫자 아닌게 있을 경우 return
                                if (isNaN(Object(oExcelData)[`co_m${i}_amt`])) {
                                    console.log((Object(oExcelData)[`co_m${i}_amt`]))                                    
                                    flag = false
                                    break;
                                }

                                // 소숫점 이하 자릿수 확인           
                                if (Object(oExcelData)[`co_m${i}_amt`].includes(`.`)) {
                                    let decimalPart = Object(oExcelData)[`co_m${i}_amt`].split(`.`)[1];
                                    if (decimalPart.length > 2) {
                                        console.log((Object(oExcelData)[`co_m${i}_amt`]))
                                        
                                        flag = false
                                        break;
                                    }
                                    else if (decimalPart.length === 1) {
                                        Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`] + "0"
                                    }
                                } else {
                                    Object(oExcelData)[`co_m${i}_amt`] = Object(oExcelData)[`co_m${i}_amt`] + ".00"
                                }

                            }

                            //ccorg_cd 판별 
                            // if (!aOrgData.find((oData)=>{oData.ccorg_cd === oExcelData.ccorg_cd})){
                            //     flag = false;
                            //     break;
                            // }

                            //년도 월 판별
                            if(flag){
                                if (oExcelData.year === String(dSearchDate.getFullYear()) && String(oExcelData.month).padStart(2, "0") === String(dSearchDate.getMonth() + 1).padStart(2, "0") && !oExcelData.ccorg_cd.includes(" ") && !oExcelData.ccorg_cd.includes(" ")) {
                                    oExcelData.month = String(oExcelData.month).padStart(2, "0");
                                    oExcelData.ver = this.getView().getModel("searchModel").getProperty("/ver"); //버전 삽입
                                } else {                                    
                                    flag = false;
                                    break;
                                }
                            }

                            //gl_account 판별
                            if(flag){
                                if(oExcelData.gl_account !== '900000' && oExcelData.gl_account !== '702201' && oExcelData.gl_account !== '702202'){
                                    flag = false;
                                    break;
                                }
                            }
                            
                            oExcelData.state = "Information"; //신규 데이터 
                            aNewData.push(oExcelData)
                        }

                        //원 데이터 삭제처리
                        let aDeleteData = [];
                        aBaseData.forEach((oBaseData) => {
                                oBaseData.state = "Warning"
                                aDeleteData.push(oBaseData)
                        }) 


                        if (!flag) {
                            MessageBox.error("데이터의 형식이 맞지 않습니다.", {title: "엑셀 형식 오류"});
                            return;
                        }

                        // aExcelData = aExcelData.concat(aDeleteData)
                        if (aExcelData.length > 0) {
                            if (!this._excelUploadDialog) {
                                let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();

                                await this.loadFragment({
                                    id: "excelUploadDialog",
                                    name: `${sComponentName}.view.fragment.ExcelUpload`,
                                    controller: this,
                                }).then(function (oDialog) {
                                    this._excelUploadDialog = oDialog;
                                }.bind(this));
                            }

                            this.getView().setModel(new JSONModel(aNewData), "excelUploadModel_new") //추가 관련
                            this.getView().getModel("UiModel").setProperty("/excelUploadNewCount", aNewData.length)
                            this.getView().setModel(new JSONModel(aChangeData), "excelUploadModel_update") //변경 관련                                    
                            this.getView().getModel("UiModel").setProperty("/excelUploadUpdateCount", aChangeData.length)
                            this.getView().setModel(new JSONModel(aDeleteData), "excelUploadModel_delete") //삭제 관련                                    
                            this.getView().getModel("UiModel").setProperty("/excelUploadDeleteCount", aDeleteData.length)
                            this.getView().getModel("UiModel").setProperty("/excelUpload", "new") //탭 변경 관련된 visible
                            this.getView().getModel("UiModel").setProperty("/excelUploadTotalCount", aBaseData.length) //기존 데이터 갯수
                            this.getView().getModel("UiModel").setProperty("/excelUploadChangeCount", aExcelData.length) //업로드될 데이터 갯수                          
                            this._excelUploadDialog.open()

                            let aTabInTable = this._excelUploadDialog.getControlsByFieldGroupId("tabinTable").filter(oControl => oControl.isA("sap.ui.table.Table"))
                            aTabInTable.forEach((oTabInTable) => {
                                oTabInTable.clearSelection();
                            })
                        } else {
                            MessageToast.show("데이터가 없습니다.");
                        }
                    }.bind(this));
                }.bind(this);

                reader.onerror = function (oError) {
                    console.error(oError);
                };

                reader.readAsArrayBuffer(oFile);
            };
        },

        onFilterSelect: function (oEvent) {
            this.getView().getModel("UiModel").setProperty("/excelUpload", oEvent.getSource().getSelectedKey());
        },
        onUploadButtonChange: function (oEvent) {
            let aSelected = oEvent.getSource().getSelectedIndices().length
            if (aSelected > 0) {
                this.getView().getModel("UiModel").setProperty("/deleteAble", false)
            } else {
                this.getView().getModel("UiModel").setProperty("/deleteAble", true)
            }
        },

        /**
           * 엑셀 업로드 Dialog 저장 및 취소 이벤트
           * @param {Event} oEvent 
           * @param {String} sFlag 저장, 취소
           */
        onExcelUploadDialogButton: async function (oEvent, sFlag) {
            if (sFlag === "Save") {

                // let aUpdateData = this.getView().getModel("excelUploadModel_update").getData()
                // aUpdateData.forEach((oData) => {
                //     delete oData.state
                // })
                let aNewData = this.getView().getModel("excelUploadModel_new").getData()
                let aDeleteData = this.getView().getModel("excelUploadModel_delete").getData()

                let sAddText = this._ymTextMaking(aNewData.length, 0, aDeleteData.length);
                await this._excelUploadDialog.setBusy(true);
                let bConfirm = await Module.messageBoxConfirm('information', sAddText+"\n실적 반영하시겠습니까?", "실적 반영");

                if (!bConfirm){
                    this._excelUploadDialog.setBusy(false);
                    return
                }

                aNewData.forEach((oData) => {
                    delete oData.state

                    //중계정 추가 로직
                    if (!!oData.gl_account) {
                        switch (oData.gl_account) {
                            case '900000':
                                oData.commitment_item = 'C900000'
                                this.getView().getModel("expenseCoModel").refresh(true)
                                break;
                            case '702202':
                                oData.commitment_item = 'C701101'
                                this.getView().getModel("expenseCoModel").refresh(true)
                                break;
                            case '702201':
                                oData.commitment_item = 'C701101'
                                this.getView().getModel("expenseCoModel").refresh(true)
                                break;
                            default:
                               break;
                        }

                    }

                    // seq 부여 관련
                    let aFliterData = aNewData.filter((oNewData) => {
                        if (
                            oNewData.seq === undefined
                            && oNewData.year === oData.year
                            && oNewData.month === oData.month
                            && oNewData.ccorg_cd === oData.ccorg_cd
                            && oNewData.gl_account === oData.gl_account)
                            return oNewData
                    })

                    if (aFliterData.length > 0) {
                        let i = 0
                        aFliterData.forEach((oFilterData) => {
                            oFilterData.seq = i
                            i++
                        }
                        )
                    }
                })

                aDeleteData.forEach((oData) => {
                    delete oData.state
                })

                let oModel = await this.getView().getModel("sga")
                // 바인딩 context update
                // if (aUpdateData.length > 0) {
                //     aUpdateData.forEach(async (oData) => {
                //         let oContext = await oModel.bindContext(`/if_expense_co(ver='${oData.ver}',seq='${oData.seq}',year='${oData.year}',month='${oData.month}',ccorg_cd='${oData.ccorg_cd}',gl_account='${oData.gl_account}')`, undefined, {
                //             $$updateGroupId: "addList"
                //         })

                //         let oRequest = await oContext.getBoundContext();

                //         for (let i = 1; i < 13; i++) { //데이터 수정
                //             oRequest.setProperty(`co_m${i}_amt`, Object(oData)[`co_m${i}_amt`]);
                //             // oRequest[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt`]
                //         }
                //     })
                // }

                // 삭제 실행
                // 바인딩 context delete
                let fSuccess = true;
                if (aDeleteData.length > 0) {
                    // let aDeleteCut = [];
                    // if (aDeleteData.length > 100) {
                    //     let nCycle =  Math.floor(aDeleteData.length / 100)// 100단위로 싸이클 결정 120 이면 2사이클 필요 
                    //     for (let nC = 0; nC < nCycle + 1; nC++) {
                    //         if (nC === 0) { // 첫 사이클 0~99
                    //             for (let i = 0; i < 100; i++) {
                    //                 aDeleteCut.push(aDeleteData[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             aDeleteCut = []; // 초기화
                    //         } else if (nC === nCycle) { //마지막 싸이클
                    //             for (let i = nC * 100; i < aDeleteData.length; i++) {
                    //                 aDeleteCut.push(aDeleteData[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             await this._Search();
                    //             aDeleteCut = []; // 초기화

                    //         } else { //중간 싸이클
                    //             for (let i = nC * 100; i < (nC + 1) * 100; i++) {
                    //                 aDeleteCut.push(aDeleteData[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             aDeleteCut = []; // 초기화

                    //         }
                    //     }
                    // } else {
                        await deleteRequest(aDeleteData).then(async () => {await this._Search();}
                        ).catch((oError) => {
                            this._excelUploadDialog.setBusy(false);
                            MessageToast.show("업로드에 오류가 발생했습니다.");
                            console.log(oError)
                            fSuccess = false
                            return;
                        })
                    // }


                    async function deleteRequest(aDeleteData) {
                        let deletePromises = aDeleteData.map(async (oData) => {
                            let oContext = oModel.bindContext(`/if_expense_co(ver='${oData.ver}',seq='${oData.seq}',year='${oData.year}',month='${oData.month}',ccorg_cd='${oData.ccorg_cd}',gl_account='${oData.gl_account}')`)
                            let oRequest = await oContext.getBoundContext();
                            await oRequest.requestObject()
                            await oRequest.delete()
                        });

                        await Promise.all(deletePromises)
                    }


                }

                if(!fSuccess) return;


               //바인딩 context new
                if (aNewData.length > 0) {
                    aNewData.forEach(async (oNewData) => {
                        oNewData.flag = "";
                        let oListBinding = await oModel.bindList("/if_expense_co", undefined, undefined, undefined, {
                            $$updateGroupId: "addList"
                        })
                        oListBinding.create(oNewData)
                    })

                }

                //submitBatch
                Promise.all([
                    oModel.submitBatch("addList")                   
                ]).then(async () => {
                    let oAccpetYM = this._getYMFormat(this.getView().getModel("UiModel").getProperty("/acceptYMTable"));
                    let oIfModel = await this.getView().getModel("if");
                    let oIfBinding = oIfModel.bindContext(`/execute_expense_co_batch(year='${oAccpetYM.year}',month='${oAccpetYM.month}')`);
                    let oIfResult = await oIfBinding.requestObject()
                    this._excelUploadDialog.setBusy(false);
                    if (oIfResult["code"] === "ok") {
                        MessageToast.show("업로드되었습니다.");
                    } else {
                        MessageToast.show("이관 처리에 실패했습니다.\n관리자에게 문의해주세요");
                    }
                    MessageToast.show("업로드되었습니다.");
                    this._excelUploadDialog.close();
                    this._tableSetting();
                }).catch((oError) => {
                    this._excelUploadDialog.setBusy(false);
                    MessageToast.show("오류가 발생했습니다.");
                    console.log(oError)
                })

            } else if (sFlag === "Close") {
                this._excelUploadDialog.close();
            } else if (sFlag === "Delete") {
                //신규
                let aSelectedTable1 = this._excelUploadDialog.getControlsByFieldGroupId("tabinTable").filter(oControl => oControl.isA("sap.ui.table.Table"))[0].getSelectedIndices()
                let oNewModel = this.getView().getModel("excelUploadModel_new")
                let i = 0;
                aSelectedTable1.forEach((target) => {
                    oNewModel.getData().splice(target - i, 1)
                    i++
                })
                this.getView().getModel("UiModel").setProperty("/excelUploadNewCount", oNewModel.getData().length)
                oNewModel.refresh(true)

                //업데이트

                let iUpdateCount = this.getView().getModel("UiModel").getProperty("/excelUploadChangeCount") //업로드될 데이터 갯수                          
                iUpdateCount = iUpdateCount - aSelectedTable1.length;
                this.getView().getModel("UiModel").setProperty("/excelUploadChangeCount", iUpdateCount) //업로드될 데이터 갯수                                          

                let aSelectedTable2 = this._excelUploadDialog.getControlsByFieldGroupId("tabinTable").filter(oControl => oControl.isA("sap.ui.table.Table"))[1].getSelectedIndices()
                let oUpdateModel = this.getView().getModel("excelUploadModel_update")
                aSelectedTable2.forEach((target) => {
                    oUpdateModel.getData().splice(target, 1)
                })
                this.getView().getModel("UiModel").setProperty("/excelUploadUpdateCount", oUpdateModel.getData().length)
                oUpdateModel.refresh(true)

                let aSelectedTable3 = this._excelUploadDialog.getControlsByFieldGroupId("tabinTable").filter(oControl => oControl.isA("sap.ui.table.Table"))[2].getSelectedIndices()
                let oDeleteModel = this.getView().getModel("excelUploadModel_delete")
                aSelectedTable3.forEach((target) => {
                    oDeleteModel.getData().splice(target, 1)
                })
                this.getView().getModel("UiModel").setProperty("/excelUploadDeleteCount", oDeleteModel.getData().length)
                oDeleteModel.refresh(true)

                this.getView().getModel("UiModel").refresh(true)

            }
        },
        _getYMFormat: function (oDate) {
            let sYear = oDate.getFullYear();
            let sMonth = (oDate.getMonth()+1).toString().padStart(2,"0")
            return {year : sYear ,month : sMonth}
        },
        onPress: async function () {
            let oView = this.getView();
            let oButton = oView.byId("menuButton");
            let sComponentName = this.getOwnerComponent().getMetadata().getComponentName();

            if (!this._oMenuFragment) {
                this._oMenuFragment = await this.loadFragment({
                    id: "menuFragment",
                    name: `${sComponentName}.view.fragment.Menu`,
                    controller: this
                }).then(function (oMenu) {
                    oMenu.openBy(oButton);
                    this._oMenuFragment = oMenu;
                    oMenu.getAggregation("items")[0].setText(`${oView.getModel("UiModel").getProperty("/thisMonth")}월 수정`)
                    oMenu.getAggregation("items")[1].setText(`${oView.getModel("UiModel").getProperty("/nextMonth")}월 신규`)
                    return this._oMenuFragment;
                }.bind(this));
            } else {
                this._oMenuFragment.openBy(oButton);
            }
        },

        onMenuAction: async function (oEvent) {
            let sFlagKeyword = oEvent.getParameter("item").mProperties.text
            let oView = this.getView();
            if (sFlagKeyword.includes("수정")) {
                let sYear = oView.getModel("searchModel").getProperty("/yearMonth").getFullYear()
                let sMonth = oView.getModel("UiModel").getProperty("/thisMonth")
                oView.getModel("searchModel").setProperty("/yearMonth", new Date(sYear, sMonth - 1))
                oView.getModel("UiModel").setProperty("/acceptYMTable", new Date(sYear, sMonth - 1))

                // this._tableSetting(); //현재 월과 설정값으로 테이블 설정
                let oFileUploader = this.byId("fileUploader");
                let oFileFinder = oFileUploader.getFocusDomRef();
                oFileFinder.click();

            } else if (sFlagKeyword.includes("신규")) {
                let sYear = oView.getModel("searchModel").getProperty("/yearMonth").getFullYear()
                let sMonth = oView.getModel("UiModel").getProperty("/nextMonth")
                oView.getModel("searchModel").setProperty("/yearMonth", new Date(sYear, sMonth - 1))
                oView.getModel("UiModel").setProperty("/acceptYMTable", new Date(sYear, sMonth - 1))

                // this._tableSetting(); //현재 월과 설정값으로 테이블 설정
                let oFileUploader = this.byId("fileUploader");
                let oFileFinder = oFileUploader.getFocusDomRef();
                oFileFinder.click();
            }


        },

        onFooterButton: async function (oEvent, sFlag) {
            if (sFlag === "edit") {
                this.getView().getModel("searchModel").setProperty("/yearMonth", this.getView().getModel("UiModel").getProperty("/acceptYMTable"))
                this._tableSetting();
                this.getView().getModel("UiModel").setProperty("/edit", true)
                let oTable = this.byId("addTargetTable")
                oTable.setSelectionMode("Multi") // 선택 모드 해제
            } else if (sFlag === "save") {
                let aData = this.getView().getModel("expenseCoModel").getData();
                let oUiModel = this.getView().getModel("UiModel");


                let sAddText = this._ymTextMaking(aData.filter((oData) => oData.state === "Information").length,
                    aData.filter((oData) => oData.state === "Error").length,
                    aData.filter((oData) => oData.state === "Warning").length);
                let bConfirm = await Module.messageBoxConfirm('information', sAddText+"\n실적 반영하시겠습니까?", "실적 반영");
                if (!bConfirm) return;

                // 삭제 추가 변경점 있는지 확인
                let oFindData = aData.find((oData) => oData.state !== "None")
                if (!oFindData) {
                    MessageToast.show("변경된 데이터가 없습니다.")
                    return;
                }

                // 삭제와 생성 데이터 추출
                let aDelete = [];
                let aCreate = [];
                let aUpdate = [];

                aData.forEach((oData) => {
                    if (oData.state === "Information") {
                        delete oData.state
                        for (let i = 1; i < 13; i++) {
                            delete Object(oData)[`co_m${i}_amt_base`]

                            Object(oData)[`co_m${i}_amt`] = String(Object(oData)[`co_m${i}_amt`]) // string화

                            if (Object(oData)[`co_m${i}_amt`].includes(',')) { //,제거
                                Object(oData)[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt`].replaceAll(',', "")
                            }

                            //소숫점 다음이 없을 경우 처리
                            if (Object(oData)[`co_m${i}_amt`].includes('.')) {
                                let aSplit = Object(oData)[`co_m${i}_amt`].split('.')
                                if (aSplit[1].length === 0) {
                                    Object(oData)[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt`] + "00"
                                }
                            }

                        }
                        aCreate.push(oData)
                    } else if (oData.state === "Warning") {
                        delete oData.state
                        for (let i = 1; i < 13; i++) {
                            delete Object(oData)[`co_m${i}_amt_base`]
                        }
                        aDelete.push(oData)
                    } else if (oData.state === "Error") {
                        delete oData.state
                        for (let i = 1; i < 13; i++) {
                            delete Object(oData)[`co_m${i}_amt_base`]
                            Object(oData)[`co_m${i}_amt`] = String(Object(oData)[`co_m${i}_amt`])

                            if (Object(oData)[`co_m${i}_amt`].includes(',')) { // string화
                                Object(oData)[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt`].replaceAll(',', "")
                            }

                            //소숫점 다음이 없을 경우 처리
                            if (Object(oData)[`co_m${i}_amt`].includes('.')) {
                                let aSplit = Object(oData)[`co_m${i}_amt`].split('.')
                                if (aSplit[1].length === 0) {
                                    Object(oData)[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt`] + "00"
                                }
                            }
                        }
                        aUpdate.push(oData)
                    }
                })

                let oModel = await this.getView().getModel("sga")

                // 삭제 실행
                // 바인딩 context delete
                let fSuccess = true;
                if (aDelete.length > 0) {
                    // let aDeleteCut = [];
                    // if (aDelete.length > 100) {
                    //     let nCycle = Math.floor(aDelete.length / 100) // 100단위로 싸이클 결정 120 이면 2사이클 필요 
                    //     for (let nC = 0; nC < nCycle + 1; nC++) {
                    //         if (nC === 0) { // 첫 사이클 0~99
                    //             for (let i = 0; i < 100; i++) {
                    //                 aDeleteCut.push(aDelete[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             aDeleteCut = []; // 초기화
                    //         } else if (nC === nCycle) { //마지막 싸이클
                    //             for (let i = nC * 100; i < aDelete.length ; i++) {
                    //                 aDeleteCut.push(aDelete[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             await this._Search();
                    //             aDeleteCut = []; // 초기화

                    //         } else { //중간 싸이클
                    //             for (let i = nC * 100; i < (nC + 1) * 100; i++) {
                    //                 aDeleteCut.push(aDelete[i])
                    //             }
                    //             await deleteRequest(aDeleteCut);
                    //             aDeleteCut = []; // 초기화

                    //         }
                    //     }
                    // } else {
                        await deleteRequest(aDelete).catch((oError) => {
                            MessageToast.show("저장에 실패하였습니다.");
                            console.log(oError)
                            fSuccess = false
                            return;
                        })
                        await this._Search();
                    // }


                    async function deleteRequest(aDeleteData) {
                        let deletePromises = aDeleteData.map(async (oData) => {
                            let oContext = oModel.bindContext(`/if_expense_co(ver='${oData.ver}',seq='${oData.seq}',year='${oData.year}',month='${oData.month}',ccorg_cd='${oData.ccorg_cd}',gl_account='${oData.gl_account}')`)
                            let oRequest = await oContext.getBoundContext();
                            await oRequest.requestObject()
                            await oRequest.delete()
                        });

                        await Promise.all(deletePromises)
                    }


                }

                if(!fSuccess)return;


                //바인딩 context new
                if (aCreate.length > 0) {
                    aCreate.forEach(async (oNewData) => {
                        oNewData.flag = "";
                        let oListBinding = await oModel.bindList("/if_expense_co", undefined, undefined, undefined, {
                            $$updateGroupId: "insertList"
                        })
                        oListBinding.create(oNewData)
                    })

                }

                //바인딩 context update
                if (aUpdate.length > 0) {
                    aUpdate.forEach(async (oData) => {
                        let oContext = await oModel.bindContext(`/if_expense_co(ver='${oData.ver}',seq='${oData.seq}',year='${oData.year}',month='${oData.month}',ccorg_cd='${oData.ccorg_cd}',gl_account='${oData.gl_account}')`, undefined, {
                            $$updateGroupId: "insertList"
                        })

                        let oRequest = await oContext.getBoundContext();

                        for (let i = 1; i < 13; i++) { //데이터 수정
                            oRequest.setProperty(`co_m${i}_amt`, Object(oData)[`co_m${i}_amt`]);
                        }
                    })
                }
                let sYear = aData[0].year
                let sMonth = aData[0].month

                // submitBatch
                await Promise.all([
                    oModel.submitBatch("insertList")
                ]).then(async () => {
                    let oAccpetYM = this._getYMFormat(this.getView().getModel("UiModel").getProperty("/acceptYMTable"));
                    let oIfModel = await this.getView().getModel("if");
                    let oIfBinding = oIfModel.bindContext(`/execute_expense_co_batch(year='${oAccpetYM.year}',month='${oAccpetYM.month}')`);
                    let oIfResult = await oIfBinding.requestObject()
                    if (oIfResult["code"] === "ok") {
                        MessageToast.show("저장이 완료되었습니다.");
                    } else {
                        MessageToast.show("이관 처리에 실패했습니다.\n관리자에게 문의해주세요");
                    }
                    this.getView().getModel("searchModel").setProperty("/yearMonth", new Date(sYear, sMonth - 1))
                    this._Search();
                }).catch((oError) => {
                    MessageToast.show("저장에 실패하였습니다.");
                    console.log(oError)
                })





            } else if (sFlag === "cancel") {
                //변경점 있는지 확인
                let aData = this.getView().getModel("expenseCoModel").getData()
                let oFindData = aData.find((oData) => oData.state !== "None")
                if (oFindData) {
                    let bConfirm = await Module.messageBoxConfirm('warning', '작성된 내용은 저장되지 않습니다. 취소하시겠습니까?', '취소 확인');
                    if (!bConfirm) return;
                }

                this._Search();

            }
        },

        checkValid :function(){
            const oTable = this.byId("addTargetTable");
            const oBinding = oTable.getBinding("rows");


            
        },

        onAfterRendering: function () {
            this.getView().$().on("click", "input", function (oEvent) {
                if ($(oEvent.target).attr("id").includes("orgId")) { return; }
                if ($(oEvent.target).attr("id").includes("GlSelect")) { return; }
                if ($(oEvent.target).attr("id").includes("searchMonthYear")) { return; }


                let value = oEvent.target.value;


                if (Number(value) === 0) {
                    oEvent.target.value = "";
                }
            })

            this.getView().$().on("focusout", "input", function (oEvent) {
                if ($(oEvent.target).attr("id").includes("orgId")) { return; }
                if ($(oEvent.target).attr("id").includes("GlSelect")) { return; }
                if ($(oEvent.target).attr("id").includes("searchMonthYear")) { return; }
                if ($(oEvent.target).attr("id").includes("ccorg_cd")) { return; }
                if ($(oEvent.target).attr("id").includes("gl_account")) { return; }
                let value = oEvent.target.value;

                if (value === '' || Number(value) === 0) {
                    oEvent.target.value = "0";
                }

            })
        },

        onChange: async function (oEvent) {
            let oModel = await this.getView().getModel("sga")

            //변경된 데이터값
            let newValue = oEvent.getParameter("value")

            //컬럼 값
            let column = oEvent.getSource().getBinding("value")?.sPath

            //행 데이터
            let oData = oEvent.getSource().getParent().getParent().oBindingContexts.expenseCoModel.getObject();
            //데이터 소스
            let oSource = oEvent.getSource()
            oSource.attachBrowserEvent("focusout", function () {
                oSource.setValueState(coreLib.ValueState.None);

            }.bind(this));



            if (column?.includes("_amt")) {
                //데이터 형식 변경                 
                let sResult = oEvent.getParameter('value')
                let sLastResult = oEvent.getSource().getLastValue()
                let sChangeTarget;

                for (let i = 0; i < sResult.length; i++) {
                    if (sResult[i] !== sLastResult[i]) {
                        sChangeTarget = sLastResult[i]
                        break;
                    }
                }


                if (sResult === null || sResult === undefined || sResult === '') //비어있는 데이터면 0
                { sResult = '0' }

                if ((/[^0-9\.,-]/g).test(sResult)) {
                    oSource.setValueState(coreLib.ValueState.Error);
                    oSource.setValueStateText("숫자를 입력해주세요.");
                }
                let iBeforLength = sResult.length // 변경전 길이


                sResult = sResult.replaceAll(/[^0-9\.-]/g, "")// 숫자 . - 를 제외한 나머지 다 제거

                sResult = minusTest(sResult) //- 맨앞에 한번만

                if (sResult.includes('-')) { //정수의 맨 앞부분 0 제거 로직
                    if (sResult.split('-')[1] !== '0' && sResult.split('-')[1] !== '') {
                        sResult = offFirstZero(sResult);
                    }
                } else {
                    sResult = offFirstZero(sResult);
                }

                function offFirstZero(sResult) {
                    if (sResult.includes('.')) { // 소숫점 포함한 경우일 경우                    
                        sResult.split('.')[0] = String(Number(sResult.split('.')[0]))//맨 앞에 0 제거용 로직                    
                    } else {
                        sResult = String(Number(sResult))//맨 앞에 0 제거용 로직
                    }

                    return sResult
                }


                function minusTest(sResult) {
                    // -는 1번만 사용 가능하게
                    if (sResult.includes('-')) { // - 있나 없나
                        if (sResult.split('-').length > 2) { // - 2개 이상?
                            sResult = sResult.replaceAll("-", "") //전체 - 제거
                            sResult = "-" + sResult //가장 앞에 - 삽입
                        }

                        if (sResult.split('-')[0].length > 0) { // 중간에 - 삽입
                            sResult = sResult.replaceAll("-", "") //전체 - 제거
                        }
                    }
                    return sResult
                }

                function maxDecimal2(sResult) {
                    if (sResult.includes('..')) { sResult = sResult.replace('..', '.') }
                    let aSplit = sResult.split('.')

                    if (aSplit[1].length >= 2 || aSplit.length > 2) { //소숫점 다음 2자리 유지 로직
                        sResult = aSplit[0] + '.' + aSplit[1][0] + aSplit[1][1]
                    } else if (aSplit[1].length === 1) {
                        sResult = aSplit[0] + '.' + aSplit[1]
                    } else if (!aSplit[1]) {
                        sResult = aSplit[0] + '.'
                    }

                    return sResult
                }

                let oDom = oEvent.getSource().getFocusDomRef();

                let cursorLocation = Number(oDom.selectionStart) // 커서위치
                let cursorLocation2 = Number(oDom.selectionEnd)


                if (sResult.length > 3) { //3글자 이상일 경우
                    if (sResult.includes('.')) { // 소숫점 포함한 경우일 경우 
                        sResult = maxDecimal2(sResult)
                        let aSplit = sResult.split('.')
                        aSplit[0] = aSplit[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") // 3글자 마다 ,삽입 

                        sResult = aSplit[0] + '.' + aSplit[1]
                    } else {
                        sResult = sResult.replace(/\B(?=(\d{3})+(?!\d))/g, ",")  // 3글자 마다 ,삽입
                    }
                } else {
                    if (sResult.includes('.')) {
                        sResult = maxDecimal2(sResult)
                    }
                }

                //커서 위치 기준으로 앞에 ,가 얼마나 추가되었는지에 대한 역산

                let afterLength = sResult.length;

                let difference = afterLength - iBeforLength

                // if(difference === 0){
                //     sResult = sResult.slice(0, (cursorLocation - 1)) + sResult.slice(0, cursorLocation)
                //     


                // }

                // 123,456에서 ,뒤에는 cursorlocation이 몇이지? 3

                if (sChangeTarget === ',') {

                    if (sResult[cursorLocation + difference] === "," && sResult[cursorLocation2 + difference] === ",") {
                        // oDom.setSelectionRange(cursorLocation+difference-1, cursorLocation+difference-1);
                        sResult = sResult.slice(0, (cursorLocation - 1)) + sResult.slice(cursorLocation)

                        // cursorLocation -= 1
                        sResult = sResult.replaceAll(/[^0-9\.-]/g, "")// 숫자 . - 를 제외한 나머지 다 제거

                        if (sResult.includes('.')) { // 소숫점 포함한 경우일 경우 
                            sResult = maxDecimal2(sResult)
                            let aSplit = sResult.split('.')
                            aSplit[0] = aSplit[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") // 3글자 마다 ,삽입 

                            sResult = aSplit[0] + '.' + aSplit[1]

                        } else {
                            sResult = sResult.replace(/\B(?=(\d{3})+(?!\d))/g, ",")  // 3글자 마다 ,삽입
                        }
                        afterLength = sResult.length;
                        difference = afterLength - iBeforLength
                    } else if (sResult[cursorLocation] === "," && sResult[cursorLocation2] === ",") {

                        // oDom.setSelectionRange(cursorLocation+difference-1, cursorLocation+difference-1);
                        sResult = sResult.slice(0, (cursorLocation - 1)) + sResult.slice(cursorLocation)

                        // cursorLocation -= 1
                        sResult = sResult.replaceAll(/[^0-9\.-]/g, "")// 숫자 . - 를 제외한 나머지 다 제거

                        if (sResult.includes('.')) { // 소숫점 포함한 경우일 경우 
                            sResult = maxDecimal2(sResult)
                            let aSplit = sResult.split('.')
                            aSplit[0] = aSplit[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") // 3글자 마다 ,삽입 

                            sResult = aSplit[0] + '.' + aSplit[1]

                        } else {
                            sResult = sResult.replace(/\B(?=(\d{3})+(?!\d))/g, ",")  // 3글자 마다 ,삽입
                        }
                        afterLength = sResult.length;
                        difference = afterLength - iBeforLength


                    }
                }

                oEvent.getSource().setValue(sResult)
                oDom.setSelectionRange(cursorLocation + difference, cursorLocation + difference)


                if (oData.state !== "Information" && oData.state !== "Warning") {
                    oData.state = "None"
                    for (let i = 1; i < 13; i++) {
                        if (Number(Object(oData)[`co_m${i}_amt`]) !== Number(Object(oData)[`co_m${i}_amt_base`])) {
                            oData.state = "Error"
                        }
                    }
                }


            }
            // 행추가 혹은 삭제가 아닐 경우 작동
            if (oData.state !== "Information" && oData.state !== "Warning") {
            } else if (oData.state === "Information") {
                oData.seq = "" //초기화
                this.getView().getModel("UiModel").setProperty("/saveAble", false)

                // 중복 entity 데이터 회피용
                let aAllData = this.getView().getModel("expenseCoModel").getData();
                if (oData.ccorg_cd && oData.gl_account) {
                    let aFindTarget = aAllData.filter((oAllData) => oData.ccorg_cd === oAllData.ccorg_cd && oData.gl_account === oAllData.gl_account)
                    if (aFindTarget.length > 2) {//데이터 중복 3개 이상
                        // seq가장 끝 번호 찾기
                        let oTargetData = aAllData.filter((oAllData) => !!oAllData.seq || oAllData.seq === 0).reduce((a, b) => {
                            return (a.seq > b.seq) ? a : b
                        })

                        //seq 부여
                        aAllData.find((oAllData) => oAllData.state === 'Information').seq = oTargetData?.seq + 1

                    } else if (aFindTarget.length === 2) {// 데이터 중복 2개짜리

                        // seq 가지고 있는
                        let oTargetData = aAllData.filter((oAllData) => !!oAllData.seq || oAllData.seq === 0)
                        //seq 부여
                        aAllData.find((oAllData) => oAllData.state === 'Information').seq = oTargetData[0]?.seq + 1

                    } else {
                        aFindTarget[0].seq = 0
                    }

                    // 신규 데이터의 요구 데이터 확인하여 버튼 활성화
                    let bFlag = true;
                    aAllData.forEach((oAllData) => {
                        if (!oAllData.ccorg_cd || !oAllData.gl_account) {//데이터 비어있는지 확인
                            bFlag = false;
                        }

                    })

                    this.getView().getModel("UiModel").setProperty("/saveAble", bFlag)
                }

                //중계정 추가 로직
                if (!!oData.gl_account) {
                    switch (oData.gl_account) {
                        case '900000':
                            oData.commitment_item = 'C900000'
                            this.getView().getModel("expenseCoModel").refresh(true)
                            break;
                        case '702202':
                            oData.commitment_item = 'C701101'
                            this.getView().getModel("expenseCoModel").refresh(true)
                            break;
                        case '702201':
                            oData.commitment_item = 'C701101'
                            this.getView().getModel("expenseCoModel").refresh(true)
                            break;
                        default:                            
                            MessageToast.show("해당하는 코드가 없습니다. 관리자에게 문의해주시기 바랍니다.");
                    }

                }

                this.getView().getModel("expenseCoModel").refresh(true)
            }


        },

        onDelete: async function (oEvent) {
            let oTable = this.byId("addTargetTable")
            let oModel = this.getView().getModel("expenseCoModel")

            let aSelectedList = oTable.getSelectedIndices();

            if (aSelectedList.length === 0) {
                let bConfirm = await Module.messageBox('warning', '삭제할 행을 선택해주세요.', '행 삭제 오류');
                if (!bConfirm) return;
            } else if (aSelectedList.length > 0) {
                let i = 0;
                aSelectedList.forEach((iSelectIndex) => {
                    if (oModel.getData()[iSelectIndex - i].state === "Information") {
                        oModel.getData().splice(iSelectIndex - i, 1)
                        i++
                    } else {
                        oModel.getData()[iSelectIndex].state = "Warning"
                    }

                })

                oModel.refresh(true)
                this.getView().getModel("searchModel").setProperty("/count", oModel.getData().length);
            }

            // 신규 데이터의 요구 데이터 확인하여 버튼 활성화
            let bFlag = true;
            oModel.getData().forEach((oAllData) => {
                if (!oAllData.seq === null || !oAllData.ccorg_cd || !oAllData.gl_account) {
                    bFlag = false;
                    return;
                }
            })

            this.getView().getModel("UiModel").setProperty("/saveAble", bFlag)

            this.getView().getModel("UiModel").setProperty("/deleteSet", false)

        },

        onResetData: async function (oEvent) {
            let iIndex = oEvent.getSource().getParent().getParent().getIndex()
            let oModel = this.getView().getModel("expenseCoModel")
            let oData = oModel.getData()[iIndex]
            for (let i = 1; i < 13; i++) {
                Object(oData)[`co_m${i}_amt`] = Object(oData)[`co_m${i}_amt_base`]
            }
            oData.state = "None"

            oModel.refresh(true);

        },

        onAdd: async function () {
            let oModel = await this.getView().getModel("expenseCoModel")
            let oYearMonth = this.getView().getModel("searchModel").getProperty("/yearMonth")
            let sVer = this.getView().getModel("searchModel").getProperty("/ver")
            let oMonth = String(oYearMonth.getMonth() + 1).padStart(2, "0")

            let oData = {
                'ver': sVer,
                'state': "Information",
                'year': String(oYearMonth.getFullYear()),
                'month': oMonth,
                'seq': ''
            }

            for (let i = 1; i < 13; i++) {
                Object(oData)[`co_m${i}_amt`] = 0;
            }

            oModel.getData().push(oData)

            oModel.refresh(true)
            this.getView().getModel("searchModel").setProperty("/count", oModel.getData().length);
            this.byId("addTargetTable").setFirstVisibleRow(oModel.getData().length - 1);

            this.getView().getModel("UiModel").setProperty("/saveAble", false)

        },
        onFormatPerformance: function (iValue, sType) {
            // if(iValue === 0){
            //     return "0"
            // }
            // return Module.valueFormat(sType, iValue)
            return iValue
        },
        onExcelFormatPerformance: function (iValue, sType) {
            return Module.valueFormat(sType, iValue)
        },

        _ymTextMaking: function (iCreate, iUpdate, iDelete) {
            let sAcceptYM = this.getView().getModel("UiModel").getProperty("/acceptYMTable");
            let sYear = sAcceptYM.getFullYear();
            let sMonth = sAcceptYM.getMonth() + 1;
            let sBaseText = `${sYear}년 ${sMonth}월`;

            if (iCreate > 0 || iUpdate > 0 || iDelete > 0) {
                // sBaseText += "\n"      
                sBaseText += "("
            } else {
                sBaseText += " 기존데이터와 동일합니다."
            }

            if (iCreate > 0) { sBaseText += `추가 ${iCreate}건` }

            if (iCreate > 0 && iUpdate > 0) { sBaseText += `, ` }

            if (iUpdate > 0) { sBaseText += `변경 ${iUpdate}건` }

            if (iDelete > 0 && iUpdate > 0) { sBaseText += `, ` }

            if (iCreate > 0 && iDelete > 0) { sBaseText += `, ` }

            if (iDelete > 0) { sBaseText += `삭제 ${iDelete}건` }

            if (iCreate > 0 || iUpdate > 0 || iDelete > 0) { sBaseText += ")" }

            return sBaseText;
        },

        _numberToExcelColumn: function (n) {
            let result = '';
            while (n > 0) {
                const mod = (n - 1) % 26;
                result = String.fromCharCode(65 + mod) + result;
                n = Math.floor((n - 1) / 26);
            }
            return result;
        },

        _checkExcelColumnExists: function (n, targetColumn) {
            const columns = [];
            for (let i = 1; i <= n; i++) {
                columns.push(this._numberToExcelColumn(i));
            }

            return columns.includes(targetColumn.toUpperCase());
        },

        _generateExcelColumns: function (n) {
            const list = [];
            for (let i = 1; i <= n; i++) {
                list.push(this._numberToExcelColumn(i))
            }
            return list;
        },

        onRowSelect2: function(oEvent){
            let iSelected = oEvent.getSource().getSelectedIndices().length

             if (iSelected > 0) {
                this.getView().getModel("UiModel").setProperty("/deleteRowAble", true)
            } else {
                this.getView().getModel("UiModel").setProperty("/deleteRowAble", false)
            }

        },

        onRowSelect: function (oEvent) {
            let iSelected = oEvent.getSource().getSelectedIndices().length

            if (iSelected > 0) {
                this.getView().getModel("UiModel").setProperty("/excelExport", true)
            } else {
                this.getView().getModel("UiModel").setProperty("/excelExport", false)
            }

        },

        onSuggestionItemSelected: function (oEvent) {
            let oInput = (oEvent.getSource());

            // 선택한 suggestionRow의 정보
            let oSelectedRow = oEvent.getParameters()["selectedRow"];
            let oBindingContext = oSelectedRow.getBindingContext("orgModel");
            let oBindingObject = oBindingContext.getObject();

            // parts에 바인딩된 path로 헤더옵션 (1,2) 구분
            let aBindings =  oInput.getBinding("value");


            //기존 저장된 db에만 수정 요청 생성
            // if (!oInput.getBindingContext().getObject("_isNew")) {
            //     // 서버에 수정 요청 생성
            //     let oModel = this.getOwnerComponent().getModel();
            //     //let sItemId = oInput.getBindingContext().getObject("item_ID");
            //     //let oUpdateContext = oModel.bindContext(`/CodesItem('${sItemId}')`, null, { $$updateGroupId: "CodesItem" });

            //     // let oItemContext = /** @type {v4Context} */ (oInput.getBindingContext());
            //     //oUpdateContext.getBoundContext().setProperty(`ccorg_cd`, oBindingObject.ccorg_cd); 
            // }

            //json 모델에 추가 
            //oInput.getBindingContext().setProperty(`ccorg_cd`, oBindingObject.ccorg_cd);

            // 아이템 이름 (카테고리)로 텍스트 설정
            oInput.setValue(`${oBindingObject.ccorg_cd}`);
            oInput.setValueState(coreLib.ValueState.None);
            oInput.closeSuggestions()

        },

        //코스트센터코드 
        checkSuggestionMatch: function (inputValue, suggestionRows) {
            let sValueState = "None";
            if (!inputValue) {
                return sValueState
            }
            //suggestion 과 동일한 값인 경우에는 true
            const match = suggestionRows?.some(row =>
                row.ccorg_cd === inputValue
            )

            //suggestion 과 동일한 값이 아닌 경우 valuestate Error
            if (!match) {
                sValueState = "Error"
            }

            return sValueState
        },

        

        





    });
});