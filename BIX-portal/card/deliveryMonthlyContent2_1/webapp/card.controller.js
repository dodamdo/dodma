sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "../../main/util/Module",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/EventBus",
], function (Controller, JSONModel, Module, ODataModel, NumberFormat, EventBus) {
    "use strict";

    return Controller.extend("bix.card.deliveryMonthlyContent2_1.card", {
        _sCanvasId: undefined,
        _sContainerId: undefined,
        _oEventBus: EventBus.getInstance(),
        _aMyChart: [],
        _sOrgTp: undefined,


        onInit: function () {
            // component별 id 설정
            this._createId();
            this._oEventBus.publish("aireport", "isCardSubscribed", {
                cardId: this.getView().getViewName()
            });
            // 차트 설정
            // this._setChart();
            this._oEventBus.subscribe("aireport", "deliContent2_1", this._setChart, this);
            this._oEventBus.subscribe("aireport", "setBusy", this._setBusy, this);
            this._setModel();
        },

        /**
         * Component별 유일한 ID 생성
         */
        _createId: function () {
            // this._aCanvasId = [];
            // this._aContainerId = [];
            // for (let i = 0; i < 1; i++) {
            this._sCanvasId = this.createId("canvas");
            this._sContainerId = this.createId("container");
            // }
            this._iMinHeight = 400;
        },

        _updateChart: async function (sChannel, sEventId, oData) {
            if (this.getView()._sOrgTp !== oData.org_tp) return;
            let aResults = await this._dataSetting(oData.data);

            let oMyChart = this._aMyChart.find(oChart => oChart.canvas.id === this._sCanvasId);
            oMyChart.data.labels = aResults.aLabel
            oMyChart.data.datasets[0].data = aResults.aMarginRate
            oMyChart.data.datasets[1].data = aResults.aMarginRateTarget
            oMyChart.data.datasets[2].data = aResults.aEmpty
            oMyChart.data.datasets[3].data = aResults.aSales
            oMyChart.data.datasets[4].data = aResults.aSalesTarget
            oMyChart.data.datasets[5].data = aResults.aEmpty
            oMyChart.data.datasets[6].data = aResults.aMargin
            oMyChart.data.datasets[7].data = aResults.aMarginTarget
            oMyChart.update();
            this.dataLoad();
        },

        _setChart: async function (sChannel, sEventId, oData) {
            if (!this.getView()._sOrgTp) {
                this.getView()._sOrgTp = oData.org_tp
            }
            if (this.getView()._sOrgTp !== oData.org_tp) return;
            // 카드
            const oCard = this.getOwnerComponent().oCard;

            // Card 높이를 컨테이너 높이와 동일하게 구성
            let sCardId = oCard.getId();
            let oParentElement = document.getElementById(sCardId).parentElement;
            let iBoxWidth = Math.floor(oParentElement.clientWidth / window.innerWidth * 90);
            let iBoxHeight = Math.floor(oParentElement.clientHeight / window.innerHeight * 90);

            let orange = "#ff7a01"
            let red = "#ea002d"
            let lightGray = "#EDF0F4"
            let gray = "#595959"



            // for (let i = 0; i < this._aCanvasId.length; i++) {
            let oHTML = this.byId("html");
            oHTML.setContent(`<div id='${this._sContainerId}' class='custom-chart-container' style='width:950px; height:400px; min-height:400px'><canvas id='${this._sCanvasId}' /></div>`);
            oHTML.attachEventOnce("afterRendering", async function () {
                // 차트 구성
                const ctx = /** @type {HTMLCanvasElement} */ (document.getElementById(this._sCanvasId)).getContext("2d");
                //데이터 요청
                let aData = await this._dataSetting(oData.data);

                // 이미 같은 org_tp에 대해 차트가 만들어진 경우 Return
                let bSetChart = this._aMyChart.find(oChart => oChart.org_tp === oData.org_tp);
                if (!!bSetChart) return;

                let oChart = new Chart(ctx, {
                    type: "bar",
                    data: {
                        labels: aData.aLabel,
                        datasets: [

                            {
                                label: "당월 마진율",
                                data: aData.aMarginRate,
                                backgroundColor: orange,
                                borderColor: orange,
                                type: "line",
                                yAxisID: 'y1',
                                datalabels: {
                                    color: orange,
                                    offset: -25,
                                    size: 12,
                                },
                            },
                            {
                                label: "목표 마진율",
                                data: aData.aMarginRateTarget,
                                backgroundColor: gray,
                                borderColor: gray,
                                type: "line",
                                yAxisID: 'y1',
                                borderWidth: 2,
                                borderDash: [5, 5],
                            },
                            {
                                label: "empty(매출)",
                                data: aData.aEmpty,
                                yAxisId: "y",
                                stack: 1,
                                datalabels: {
                                    color: "black",
                                    offset: 18,
                                    size: 15,
                                    anchor: 'start',
                                    align: 'bottom',
                                    display: true
                                },
                            },
                            {
                                label: "당월 실적(매출)",
                                data: aData.aSales,
                                backgroundColor: red,
                                yAxisID: "y",
                                stack: 1,
                                datalabels: {
                                    color: "red",
                                    offset: 0,
                                    size: 15,
                                    align: 'bottom',
                                },
                            },
                            {
                                label: "목표 실적(매출)",
                                data: aData.aSalesTarget,
                                backgroundColor: lightGray,
                                yAxisID: "y",
                                stack: 1,
                                datalabels: {
                                    color: red,
                                    offset: - 20,
                                    size: 15,
                                    display: false
                                },

                            },
                            {
                                label: "empty(마진)",
                                data: aData.aEmpty,
                                yAxisId: "y",
                                stack: 2,
                                datalabels: {
                                    color: "black",
                                    offset: 18,
                                    size: 15,
                                    anchor: 'start',
                                    align: 'bottom',
                                    display: true
                                },
                            },
                            {
                                label: "당월 실적(마진)",
                                data: aData.aMargin,
                                backgroundColor: "pink",
                                yAxisID: "y",
                                stack: 2,
                                datalabels: {
                                    color: "pink",
                                    offset: 0,
                                    size: 15,
                                },
                            },
                            {
                                label: "목표 실적(마진)",
                                data: aData.aMarginTarget,
                                backgroundColor: lightGray,
                                yAxisID: "y",
                                stack: 2,
                                datalabels: {
                                    color: red,
                                    offset: - 20,
                                    size: 15,
                                },
                            },
                        ]
                    },

                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        layout: {
                            padding: {
                                top: 40,
                                bottom: 0,
                                left: 0,
                                right: 0,
                            }
                        },
                        plugins: {
                            legend: {
                                display: true,
                                position: 'bottom',
                                tooltip: {
                                    enabled: false
                                },
                                labels: {
                                    padding: 5,
                                    usePointStyle: true,
                                    generateLabels(chart) {
                                        return [
                                            {
                                                text: '당월 마진율',
                                                fillStyle: orange,
                                                strokeStyle: orange,
                                                lineWidth: 1,
                                                hidden: false,
                                                datasetIndex: 0,
                                                pointStyle: 'line',
                                                pointBackgroundColor: orange,
                                                pointBorderColor: "white",
                                                pointBorderWidth: 3,
                                                pointRadius: 6,
                                            },
                                            {
                                                text: '목표 마진율',
                                                fillStyle: gray,
                                                strokeStyle: gray,
                                                lineWidth: 1,
                                                hidden: false,
                                                datasetIndex: 1,
                                                pointStyle: 'line',
                                                pointBackgroundColor: gray,
                                                pointBorderColor: "white",
                                                pointBorderWidth: 3,
                                                pointRadius: 6,
                                            },
                                            {
                                                text: '목표 실적',
                                                fillStyle: lightGray,
                                                strokeStyle: lightGray,
                                                lineWidth: 1,
                                                hidden: false,
                                                datasetIndex: 2,
                                                pointStyle: 'rect'
                                            },
                                            {
                                                text: '당월 실적',
                                                fillStyle: red,
                                                strokeStyle: red,
                                                lineWidth: 1,
                                                hidden: false,
                                                datasetIndex: 3,
                                                pointStyle: 'rect'
                                            }

                                        ]
                                    }
                                }

                            },
                            datalabels: {
                                clip: false,
                                display:
                                    function (context) {
                                        if (context.dataset.label === '목표 마진율') {
                                            return false
                                        } else {
                                            if (context.dataset.label === '목표 실적(마진)') {
                                                if (context.chart.data.datasets[7].data[context.dataIndex]) {
                                                    return false
                                                }
                                            }

                                            if (context.dataset.label === '목표 실적(매출)') {
                                                if (context.chart.data.datasets[4].data[context.dataIndex]) {
                                                    return false
                                                }
                                            }
                                            // if (context.dataset.label === '목표 실적(마진)') {
                                            //     if (context.chart.data.datasets[4].data[context.dataIndex] < 100000000) {
                                            //         return false
                                            //     }
                                            // }

                                            // if (context.dataset.label === '목표 실적(매출)') {
                                            //     if (context.chart.data.datasets[2].data[context.dataIndex] < 100000000) {
                                            //         return false
                                            //     }
                                            // }
                                            return true
                                        }
                                    },
                                color: red,
                                anchor: 'start',
                                align: 'bottom',
                                font: {
                                    weight: 'bold',
                                    size: 12
                                },
                                offset: -3,
                                formatter: function (value, context) {
                                    // if (context.dataset.label === '당월 실적(마진)') {
                                    //     return "마진"
                                    // } else if (context.dataset.label === '당월 실적(매출)') {
                                    //     return "매출"
                                    // } else
                                    if (context.dataset.label === 'empty(마진)') {
                                        return "마진"
                                    } else if (context.dataset.label === 'empty(매출)') {
                                        return "매출"
                                    }
                                    // if (context.dataset.label === '목표 실적(마진)') {
                                    //     value = context.chart.data.datasets[4].data[context.dataIndex]
                                    // } else if (context.dataset.label === '목표 실적(매출)') {
                                    //     value = context.chart.data.datasets[2].data[context.dataIndex]
                                    // }
                                    if (value === 0) {
                                        return 0;
                                    }

                                    if (value > 100 || value < 0) {
                                        var oNumberFormat = NumberFormat.getFloatInstance({
                                            groupingEnabled: true,
                                            groupingSeparator: ',',
                                            groupingSize: 3,
                                            decimals: 0
                                        });
                                        return oNumberFormat.format(value / 100_000_000);
                                    } else if (context.dataset.label === '당월 마진율') {
                                        var oNumberFormat = NumberFormat.getFloatInstance({
                                            groupingEnabled: true,
                                            groupingSeparator: ',',
                                            groupingSize: 3,
                                            decimals: 2
                                        });
                                        return oNumberFormat.format(value) + "%";
                                    }
                                }
                            }
                        },
                        scales: {
                            x: {
                                stacked: true,
                                barPercentage: 1,
                                categoryPercentage: 1,
                                border: {
                                },
                                grid: {
                                    display: false
                                },
                                ticks: {
                                    padding: 35,
                                    font: {
                                        size: 13,
                                        weight: 500
                                    },

                                }
                            },
                            y: {
                                type: "linear",
                                display: true,
                                position: 'left',
                                stacked: true,
                                ticks: {
                                    callback: function (value) {
                                        if (value % 100000000 === 0) {
                                            return (value / 100000000).toLocaleString() + '억';
                                        };
                                    }
                                },
                                beginAtZero: true,
                                min: 0,
                                title: {
                                    display: false,
                                    text: '금액(억원)',
                                    padding: {
                                        top: 0,
                                        bottom: 0,
                                    }


                                },


                            },
                            y1: {
                                type: "linear",
                                display: true,
                                grid: {
                                    display: false
                                },
                                position: 'right',
                                ticks: {
                                    callback: function (value) {
                                        return value + '%';
                                    }
                                },
                                title: {
                                    display: false,
                                    text: '마진율(%)',
                                }


                            }


                        }
                    },
                    plugins: [ChartDataLabels],

                })
                oChart.org_tp = oData.org_tp;
                this._aMyChart?.push(oChart);
                this._oEventBus.subscribe("aireport", "deliContent2_1", this._updateChart, this);
                //this._ovserveResize(this.byId(this._aContainerId[i]), i)
                this.dataLoad();
            }.bind(this));

            // }
            this.getView().getModel("ui").setProperty("/bBusyFlag", false);
            this.byId("cardContent").setBusy(false)
        },

        dataLoad: function () {
            const oEventBus = sap.ui.getCore().getEventBus();
            oEventBus.publish("CardChannel", "CardFullLoad", {
                cardId: this.getView().getViewName()
            })
        },


        _ovserveResize: function (oElement, i) {

            if (!this._resizeObserver) {
                this._resizeObserver = new ResizeObserver(() => {
                    this._oMyChart[i].resize()
                })

            }
        },

        _dataSetting: async function (oData) {
            // let aResults = await this._setData();
            let aResults = oData;
            let aData;
            let aLabel = [];
            let aSalesTarget = [];
            let aSales = [];
            let aMargin = [];
            let aMarginTarget = [];
            let aMarginRate = [];
            let aMarginRateTarget = [];
            let aEmpty = [];

            aResults.forEach(
                function (result) {
                    aLabel.push(result.org_name)
                    aMargin.push(result.margin)
                    aSales.push(result.sale)
                    aSalesTarget.push(result.sale_target - result.sale)
                    aMarginTarget.push(result.margin_target - result.margin)
                    aMarginRate.push(result.margin_rate)
                    if (result.sale_target === 0) {
                        aMarginRateTarget.push(0)
                    } else {
                        aMarginRateTarget.push(result.margin_target / result.sale_target * 100)
                    }
                    aEmpty.push(0)
                }
            )

            aData = { aLabel, aMargin, aSales, aSalesTarget, aMarginTarget, aMarginRate, aMarginRateTarget, aEmpty }

            return aData;
        },






        _setData: async function () {
            let oData = JSON.parse(sessionStorage.getItem("aiReport"));
            // 파라미터
            let iYear = oData.year
            let sMonth = oData.month
            let sOrgId = oData.orgId;
            let sType = oData.type

            const oModel = new ODataModel({
                serviceUrl: "../odata/v4/pl_api/",
                synchronizationMode: "None",
                operationMode: "Server"
            });

            let sPath = `/get_actual_m_sale_org_pl(year='${iYear}',month='${sMonth}',org_id='${sOrgId}',org_tp='${sType}')`

            let aData;

            await Promise.all([
                oModel.bindContext(sPath).requestObject(),
            ]).then(function (aResults) {
                aData = aResults[0].value
            }.bind(this))
                .catch((oErr) => {
                    Module.displayStatus(this.getOwnerComponent().oCard, oErr.error.code, this.byId("cardContent"));
                });
            return aData;
        },
        _setModel: function () {
            this.getView().setModel(new JSONModel({ bBusyFlag: true }), "ui")
        },
        _setBusy: function () {
            this.getView().setModel(new JSONModel({ bBusyFlag: true }), "ui")
        },

    });
});           