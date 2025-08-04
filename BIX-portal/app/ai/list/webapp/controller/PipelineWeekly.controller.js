sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/control/Modules",
    "sap/ui/core/EventBus",
    "sap/ui/core/routing/HashChanger",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/ui/model/Sorter"
],
    function (
        Controller,
        JSONModel,
        Modules,
        EventBus,
        HashChanger,
        Filter,
        FilterOperator,
        ODataModel,
        Sorter
    ) {
        "use strict";

        /**
         * @param {typeof sap.ui.core.mvc.Controller} Controller
         * @typedef {sap.ui.base.Event} Event
         */
        return Controller.extend("bix.ai.list.controller.PipelineWeekly", {
            /**
             *  eventBus 전역 객체 
             */
            _oEventBus: EventBus.getInstance(),

            /**
             *  초기 안전한 카드 데이터로딩 저장 변수
             */
            _iCardSubs: 0,
            _sCardSet: new Set(),

            onInit: function () {
                const myRoute = this.getOwnerComponent().getRouter().getRoute("PipelineWeekly");
                myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
                this._oEventBus.subscribe("CardWeekChannel", "CardWeekFullLoad", this._onCardReady, this);
                this._oEventBus.subscribe("aireport", "isWeekCardSubscribed", this._onCardSubscribed, this)
            },

            onMyRoutePatternMatched: async function (oEvent) {
                // 해시 설정
                this.oArguments = oEvent.getParameters()["arguments"];

                // 첫 페이지 고정
                const oCarousel = this.byId("carousel");
                if (oCarousel) {
                    oCarousel.setActivePage(oCarousel.getPages()[0]);
                }
                // 스크롤 상단 고정
                let oPage = this.byId("carouselPage")
                if (oPage) { oPage.scrollTo(0); }

                this._oEventBus.subscribe("aiReport", "newData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "newBauData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "deselData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "deselBauData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "negoData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "negoBauData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "comData", this._setModel, this);
                this._oEventBus.subscribe("aiReport", "comBauData", this._setModel, this);

                await this._setTopOrgModel();
                await this._setSelectModel();

                // URL 해시 설정
                if (!this._hashFlag) {
                    this._setHash(this.oArguments);
                }
            },

            onBeforeRendering: function () {
                this._countViewContainCard();
            },

            onCreateSnapshot: function () {
                const oUiModel = this.getView().getModel("uiModel");

                // 테스트용 파라미터 값들
                /* 주간 파이프라인 보고서 */
                const sType = "W";
                const sReportId = "all_weekly_report";
                const sReportPeriod = "2025-06-W3";

                /* 월마감 보고서 
                const sType = "M";
                const sReportId = "delivery_monthly_report";
                const sReportPeriod = "2025-06";
                */

                // 로딩 상태 설정
                //oUiModel.setProperty("/snapshotBusyFlag", true);

                // URL 파라미터 인코딩
                const sUrl = `/odata/v4/report/create_snapshot` +
                    `(type='${encodeURIComponent(sType)}'` +
                    `,report_id='${encodeURIComponent(sReportId)}'` +
                    `,report_period='${encodeURIComponent(sReportPeriod)}')`;

                jQuery.ajax({
                    url: sUrl,
                    type: "GET",
                    success: function (oData) {
                        //oUiModel.setProperty("/snapshotBusyFlag", false);
                        console.log("스냅샷이 성공적으로 생성되었습니다");
                        console.log("Response:", oData);
                    },
                    error: function (oError) {
                        //oUiModel.setProperty("/snapshotBusyFlag", false);
                        console.error("Error:", oError);
                        const sErrorMsg = oError.responseJSON?.error?.message || "스냅샷 생성 중 오류가 발생했습니다";
                        console.log(sErrorMsg);
                    }
                });
            },

            _onCardSubscribed: function (sChannelId, sEventId, oData) {
                this._iCardSubs++;
                if (this._iCardSubs === this._iCardCount && !this._isCardLoaded) {
                    /**
                     *  안전하게 카드가 로딩된 후 (subscribed 후) publish 날릴 수 있게 설정 
                     */
                    this._setHash(this.oArguments);
                    this._isCardLoaded = true;
                    return;
                }
            },

            _onCardReady: function (sChannelId, sEventId, oData) {
                this._sCardSet.add(oData.cardId); // 중복 제거
                if (this._sCardSet.size === this._iCardCount) {
                    this.getView().getModel("uiModel").setProperty("/bPdfFlag", true);
                    this.getView().getModel("uiModel").setProperty("/busyFlag", false);
                    // this._oEventBus.unsubscribe("CardWeekChannel", "CardWeekFullLoad", this._onCardReady, this);
                    this._sCardSet.clear();
                    this._iCardCount = 0;
                }
            },

            _countViewContainCard: function () {
                let iCardCount = 0;
                const aCard = this.getView().findAggregatedObjects(true, function (oControl) {
                    return oControl.isA("sap.ui.integration.widgets.Card");
                });
                aCard.forEach(oCard => {
                    iCardCount++;
                })
                this._iCardCount = iCardCount;
            },

            /**
             * 연, 월, 주차 해시 설정
             */
            _setHash: function (oArguments) {
                // 컴포넌트 경로가 다른 경우 Return
                let sCurrHash = HashChanger.getInstance().getHash();
                if (!sCurrHash.includes("PipelineWeekly")) return;

                let oDateData = this.getView().getModel("selectModel").getData();
                // dateModel에 해시 정보에 대한 항목이 없으면 첫 번째 항목으로 고정
                let oSelectedDate = oDateData.find(oWeek => {
                    let year = oWeek.report_period.split("-")[0]  // '2025'
                    let month = oWeek.report_period.split("-")[1]  // '06'
                    let weekNo = oWeek.report_period.split("-")[2].substring(1)  // '1'
                    return year == oArguments.year && month == oArguments.month && weekNo == oArguments.weekNo
                });

                if (!oSelectedDate) {
                    oSelectedDate = oDateData[0];
                    let year = oDateData[0].report_period.split("-")[0]
                    let month = oDateData[0].report_period.split("-")[1]
                    let weekNo = oDateData[0].report_period.split("-")[2].substring(1)
                    // 선택된 항목이 없으면 강제로 첫 번째 항목으로 해시 설정
                    let sHash = sCurrHash.split("/")[0];
                    let sNewHash = sHash + `/${year}/${month}/${weekNo}`;
                    window.location.href = "/main/aiReportWeek.html#/" + sNewHash
                }

                // 선택된 항목으로 uiModel 생성
                let bCheckMonth = Number(oSelectedDate.report_period.split("-")[1]) // 현재 월 계산
                let sFlag = (bCheckMonth <= 5) ? "상반기" : "하반기";
                this.getView().setModel(new JSONModel(
                    {
                        selectedKey: oSelectedDate["id"],
                        halfYear: sFlag,
                        bPdfFlag: false,
                        busyFlag: true
                    }), "uiModel");

                // 선택된 dateModel 항목으로 Select Change 이벤트 실행
                let oSelect = this.byId("selectWeek");
                let oSelectedItem = oSelect.getItems().find(oItem => {
                    let oBindingObject = oItem.getBindingContext("selectModel").getObject();
                    let year = oBindingObject.report_period.split("-")[0]
                    let month = oBindingObject.report_period.split("-")[1]
                    let weekNo = oBindingObject.report_period.split("-")[2].substring(1)

                    let selectedYear = oSelectedDate.report_period.split("-")[0]
                    let selectedMonth = oSelectedDate.report_period.split("-")[1]
                    let selectedWeekNo = oSelectedDate.report_period.split("-")[2].substring(1)

                    return year == selectedYear
                        && month == selectedMonth
                        && weekNo == selectedWeekNo
                })
                // let oSelectedItem = oSelect.getSelectedItem();
                oSelect.fireChange({ selectedItem: oSelectedItem })
                this._hashFlag = false;
            },

            /**
             * 주차 Select 선택 이벤트
             * @param {Event} oEvent 
             */
            onChange: function (oEvent) {
                // 조직 재 선택했을 시 pdf 버튼 ui 제어
                this.getView().getModel("uiModel").setProperty("/bPdfFlag", false)
                this.getView().getModel("uiModel").setProperty("/busyFlag", true)
                this._countViewContainCard();

                const sSelectedKey = oEvent?.getParameters()["selectedItem"].getKey();
                const aDateData = this.getView().getModel("selectModel").getProperty("/")

                const oSelectedItem = aDateData.find(oData => oData.id == sSelectedKey);

                const sReportPeriod = oSelectedItem['report_period']
                const sSplitPeriod = sReportPeriod.split("-")
                const sCurrHash = HashChanger.getInstance().getHash().split("/");

                let year = sSplitPeriod[0];
                let month = sSplitPeriod[1];
                let weekNo = sSplitPeriod[2].substring(1);
                let currYear = sCurrHash[1]
                let currMonth = sCurrHash[2]
                let currWeekNo = sCurrHash[3]

                if (year !== currYear || month !== currMonth || weekNo !== currWeekNo) {
                    this.getOwnerComponent().getRouter().navTo("PipelineWeekly", {
                        year: year,
                        month: month,
                        weekNo: weekNo,
                    });
                    this._oEventBus.publish("aiReport", "dateData", { exId: sSelectedKey })
                    this._oEventBus.publish("aiReport", "dateDataTable", { exId: sSelectedKey })
                }
                this._oEventBus.publish("aiReport", "dateData", { exId: sSelectedKey })
                this._oEventBus.publish("aiReport", "dateDataTable", { exId: sSelectedKey })

            },

            /**
             * 각 카드에 사용할 세션값 저장
             * @param {*} oData  조직 데이터
             * @param {*} startDate 
             * @param {*} endDate 
             */
            _setSessionItem: function (oData, startDate, endDate) {
                const oDataModel = this.getView().getModel("topOrgModel").getData();
                sessionStorage.setItem("aiWeekReport", JSON.stringify({
                    org_id: oDataModel.org_id,
                    start_date: String(startDate),
                    end_date: String(endDate),
                }));
                this._oEventBus.publish("aireport", "dateData");
            },

            /**
            * 최상위 조직 값 모델 설정
            */
            _setTopOrgModel: async function () {
                const andFilter = new Filter([
                    new Filter("org_id", FilterOperator.NE, null),
                    new Filter([
                        new Filter("org_parent", FilterOperator.EQ, null),
                        new Filter("org_parent", FilterOperator.EQ, ''),
                    ], false)
                ], true)

                // 전사조직 모델 세팅
                const oModel = this.getOwnerComponent().getModel();
                const oBinding = oModel.bindList("/org_full_level", undefined, undefined, andFilter)
                await oBinding.requestContexts().then((aContext) => {
                    const aData = aContext.map(ctx => ctx.getObject());
                    this.getView().setModel(new JSONModel(aData[0]), "topOrgModel");
                })
            },

            // DB로 가져온 주차 데이터 select에서 한글로 변환
            onRePortPeriodToKor: function (sValue) {
                if (!sValue) return;
                let modifiedValue = sValue.match(/^(\d{4})-(\d{2})-W(\d)$/);
                if (modifiedValue) {
                    return modifiedValue[1] + "년 " + parseInt(modifiedValue[2], 10) + "월 " + modifiedValue[3] + "주차"
                }
            },

            _setSelectModel: async function () {
                const oModel = new ODataModel({
                    serviceUrl: "../odata/v4/report/",
                    synchronizationMode: "None",
                    operationMode: "Server"
                });
                const andFilter = new Filter([
                    new Filter("report_period", FilterOperator.NE, null),
                    new Filter("type", FilterOperator.EQ, "W")
                ], true)
                const oSorter = [new Sorter("report_period", true)]

                try {
                    const oBinding = oModel.bindList("/Execution", undefined, oSorter, andFilter)
                    await oBinding.requestContexts().then((aContext) => {
                        const aData = aContext.map(ctx => ctx.getObject());
                        this.getView().setModel(new JSONModel(aData), "selectModel");
                    })
                } catch (error) {
                    console.error(error)
                }
            },

            _setDate: function () {
                let today = new Date();
                let day = today.getDay();

                let monday = new Date(today);
                monday.setDate(today.getDate() - ((day + 6) % 7));

                let sunday = new Date(monday);
                sunday.setDate(monday.getDate() + 6);

                return {
                    monday: this._formatDate(monday),
                    sunday: this._formatDate(sunday)
                }
            },
            _setModel: function (sChannelId, sEventId, oData) {
                switch (sEventId) {
                    case "newData": this.getView().setModel(new JSONModel(oData), "newData")
                        break;
                    case "newBauData": this.getView().setModel(new JSONModel(oData), "newBauData")
                        break;
                    case "deselData": this.getView().setModel(new JSONModel(oData), "deselData")
                        break;
                    case "deselBauData": this.getView().setModel(new JSONModel(oData), "deselBauData")
                        break;
                    case "negoData": this.getView().setModel(new JSONModel(oData), "negoData")
                        break;
                    case "negoBauData": this.getView().setModel(new JSONModel(oData), "negoBauData")
                        break;
                    case "comData": this.getView().setModel(new JSONModel(oData), "comData")
                        break;
                    case "comBauData": this.getView().setModel(new JSONModel(oData), "comBauData")
                        break;
                }
            },

            onPDF: async function () {
                this.byId("carousel").setBusy(true);
                try {
                    const oCarousel = this.byId("carousel")
                    const pageId = oCarousel.getPages().map(page => page.getId());

                    let currentPageId = oCarousel.getActivePage();
                    let activeIdx = pageId.indexOf(currentPageId);
                    if (activeIdx === -1) activeIdx = 0;
                    const pdf = new window.jspdf.jsPDF({
                        orientation: "portrait",
                        unit: "mm",
                        format: "a4"
                    })
                    for (let i = 0; i < pageId.length; i++) {
                        oCarousel.setActivePage(pageId[i]);

                        await new Promise(res => setTimeout(res, 200));

                        const currPageDom = sap.ui.getCore().byId(pageId[i]).getDomRef();
                        const canvas = await html2canvas(currPageDom, { scale: 1.5 })
                        const imgData = canvas.toDataURL("image/png");
                        const imgProps = pdf.getImageProperties(imgData);
                        const pdfWidth = pdf.internal.pageSize.getWidth();
                        const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
                        if (i > 0) pdf.addPage();
                        pdf.addImage(imgData, "PNG", 0, 0, pdfWidth, pdfHeight);
                    }

                    const sWeekName = this.getView().getModel("uiModel").getProperty("/weekName")
                    const sFileName = sWeekName + "\n" + "주간리포트.pdf";

                    pdf.save(sFileName);
                    oCarousel.setActivePage(pageId[activeIdx])
                } catch (e) {
                    console.error("PDF 생성 오류", e)
                }
                this.byId("carousel").setBusy(false);
            },

            onCancel: function () {
                this.getOwnerComponent().getRouter().navTo("RouteMain")
                const oCarousel = this.byId("carousel");
                if (oCarousel) {
                    oCarousel.setActivePage(oCarousel.getPages()[0]);
                }
            },

            _formatDate: function (date) {
                let year = date.getFullYear();
                let month = String(date.getMonth() + 1).padStart(2, '0');
                let day = String(date.getDate()).padStart(2, '0');
                return `${year}-${month}-${day}`
            },

            onPageChanged: function (oEvent) {
                // 페이지 실행 중 데이터 재로드 방지
                let oSelect = this.byId("selectWeek");
                const oData = this.getView().getModel("topOrgModel").getData()
                let sSelectedKey = oSelect.getSelectedItem().getBindingContext("selectModel").getObject()['id'];
                this._oEventBus.publish("aiReport", "dateLoadTable", { exId: sSelectedKey })
            },
        });
    });
