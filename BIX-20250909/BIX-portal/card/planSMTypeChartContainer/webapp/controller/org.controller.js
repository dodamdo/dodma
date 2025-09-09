
sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/odata/v4/ODataModel",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/EventBus",
    "bix/common/library/control/Modules",
], function (Controller, JSONModel, ODataModel, NumberFormat, EventBus, Module) {
    "use strict";

    /**
     * @typedef {sap.m.Select} Select
     */
    return Controller.extend("bix.card.planSMTypeChartContainer.controller.org", {
        _oEventBus: EventBus.getInstance(),
        _oSearchData:{},
        onInit: function () {
            // EventBus 수신
            let sCardName = this.getOwnerComponent().getModel("uiModel").getProperty("/cardName");
            let sViewName = this.getView().getViewName().split(".").pop();
            this._oEventBus.subscribe("pl", `${sCardName}_${sViewName}`, this._dataRequest, this);
        },

        _dataRequest: async function (sChannelId, sEventId, oData) {                   
            // 파라미터
            oData = JSON.parse(sessionStorage.getItem("initSearchModel"));
            let oSelectData = this.getOwnerComponent().getModel("selectModel").getData();

            let dYearMonth = new Date(oData.yearMonth);
            let iYear = dYearMonth.getFullYear();
            let sMonth = String(dYearMonth.getMonth() + 1).padStart(2, "0");

            // 검색 조건을 통해서 검색 조건이 동일할 경우 재 검색 pass
            let aKeys = ['orgId', 'yearMonth']
            let isDiff = aKeys.find(sKey => oData[sKey] !== this._oSearchData[sKey])
            if(!isDiff){
                this._oEventBus.publish("pl", "setBusy");
                return;
            }

            // 전역변수에 저장
            this._oSearchData = oData;

            // 이전 데이터 보이지 않게 비우기
            this.getView().setModel(new JSONModel([]), "model")

            const oModel = this.getOwnerComponent().getModel('pl')


            let aBindingPath = {};

            if (oSelectData.find(oData => oData.sub_key === "org")) {   // 조직
                aBindingPath["org"]=(`/get_forecast_pl_sale_margin_org_detail(year='${iYear}',month='${sMonth}',org_id='${oData.orgId}')`);
            }
           
            let aData = []; 

            let aList = Object.keys(aBindingPath)
            let aPath = [];

            aList.forEach((sName)=>{
                aPath.push(aBindingPath[sName])
            })

            await Promise.all(
                aPath.map(sPath => oModel.bindContext(sPath).requestObject()))
            .then(function (aResults) {
                let i = 0;
                aList.forEach(
                    (sName)=>{
                    if(sName === "org"){
                        let oModel = this._chartSetting(aResults[i].value)
                        this.getView().setModel(new JSONModel(oModel), "model")
                        Module.displayEmptyByChart(this.getOwnerComponent().oCard, aResults[i].value,this.byId("loadingBox2"));
                        i++
                    }
                    //  else if(sName === "org_delivery"){
                    //     let oModel = this._chartSetting(aResults[i].value)
                    //     this.getView().setModel(new JSONModel(oModel), "model3")
                    //     Module.displayEmptyByChart(this.getOwnerComponent().oCard, aResults[i].value,this.byId("loadingBox3"));
                    //     i++
                    // } else if(sName === "org_account"){
                    //     let oModel = this._chartSetting(aResults[i].value)
                    //     this.getView().setModel(new JSONModel(oModel), "model4")
                    //     Module.displayEmptyByChart(this.getOwnerComponent().oCard, aResults[i].value,this.byId("loadingBox4"));
                    //     i++
                    // } else if(sName === "account"){
                    //     let oModel = this._chartSetting2(aResults[i].value)
                    //     this.getView().setModel(new JSONModel(oModel), "model2")
                    //     Module.displayEmptyByChart(this.getOwnerComponent().oCard, aResults[i].value,this.byId("loadingBox1"));
                    //     i++
                    // }
                })
                
            }.bind(this))
            .catch((oErr) => {
                Module.displayStatusForError(this.getOwnerComponent().oCard, oErr, this.byId("flexBox"));
            });

            this._oEventBus.publish("pl", "setBusy");

        },

        _chartSetting: function (aData) {
            let aModelData = [];
            let aSale = aData.filter(data => data.type === '매출')
            let aMargin = aData.filter(data => data.type === '마진')

            for (let i = 0; i < aSale.length; i++) {
                let oMargin = aMargin.find(margin => margin.org_id === aSale[i].org_id)
                let oModel = {
                    "org_name": aSale[i].org_name ? aSale[i].org_name : aSale[i].account_nm,
                    "target_margin": oMargin.forecast_value - oMargin.plan_ratio,
                    "target_sale": aSale[i].forecast_value - aSale[i].plan_ratio,
                    "curr_margin": oMargin.forecast_value,
                    "curr_sale": aSale[i].forecast_value,
                    "yoy_margin_rate": (oMargin.forecast_value - oMargin.yoy) === 0 ? 0 : oMargin.forecast_value / (oMargin.forecast_value - oMargin.yoy),
                    "yoy_sale_rate": (aSale[i].forecast_value - aSale[i].yoy) === 0 ? 0 : aSale[i].forecast_value / (aSale[i].forecast_value - aSale[i].yoy),
                    "last_sale": aSale[i].forecast_value - aSale[i].yoy,
                    "last_margin": oMargin.forecast_value - oMargin.yoy,
                    "target_margin_rate": (oMargin.forecast_value - aSale[i].plan_ratio) === 0 ? 0 : (oMargin.forecast_value - aSale[i].plan_ratio) / (oMargin.forecast_value - aSale[i].plan_ratio),
                    "plan_ratio": (aSale[i].forecast_value - aSale[i].plan_ratio) === 0 ? 0 : aSale[i].forecast_value / (aSale[i].forecast_value - aSale[i].plan_ratio),
                }
                aModelData.push(oModel)

            }

            //console.log(aModelData)

            let aTransData = [];
            aModelData.forEach(
                function (data) {
                    let sale_type, margin_type, marginrate_type, sale_size, sale_size2, sale_difference, margin_size, margin_size2, margin_difference, yoy_type;
                    if (data.curr_sale >= data.last_sale) {
                        sale_type = true
                        if (data.target_sale !== 0) {
                            sale_size = data.curr_sale / data.target_sale * 100 + "%"
                            sale_size2 = (100 - (data.curr_sale / data.target_sale * 100)) + "%"
                            if (data.target_sale >= data.curr_sale) {
                                sale_difference = data.target_sale - data.curr_sale
                            } else {
                                sale_difference = 0
                            }

                        } else {
                            sale_size = "100%"
                            sale_size2 = "0%"
                            sale_difference = 0
                        }

                    } else {
                        sale_type = false
                        if (data.target_sale !== 0) {
                            sale_size = data.curr_sale / data.target_sale * 100 + "%"
                            sale_size2 = (100 - (data.curr_sale / data.target_sale * 100) - data.last_sale / data.target_sale * 100) + "%"
                            if (data.target_sale >= data.curr_sale) {
                                sale_difference = data.target_sale - data.curr_sale
                            } else {
                                sale_difference = 0
                            }

                        } else {
                            sale_size = "100%"
                            sale_size2 = "0%"
                            sale_difference = 0
                        }
                    }

                    if (data.curr_margin >= data.last_margin) {
                        margin_type = true
                        if (data.target_margin !== 0) {
                            margin_size = data.curr_margin / data.target_margin * 100 + "%"
                            margin_size2 = (100 - (data.curr_margin / data.target_margin * 100)) + "%"

                            if (data.target_margin >= data.curr_margin) {
                                margin_difference = data.target_margin - data.curr_margin
                            } else {
                                margin_difference = 0
                            }
                        } else {
                            margin_size = "100%"
                            margin_size2 = "0%"
                            margin_difference = 0
                        }

                    } else {
                        margin_type = false
                        if (data.target_margin !== 0) {
                            margin_size = data.curr_margin / data.target_margin * 100 + "%"
                            margin_size2 = (100 - (data.curr_margin / data.target_margin * 100) - data.last_margin / data.target_margin * 100) + "%"

                            if (data.target_margin >= data.curr_margin) {
                                margin_difference = data.target_margin - data.curr_margin
                            } else {
                                margin_difference = 0
                            }

                        } else {
                            margin_size = "100%"
                            margin_size2 = "0%"
                            margin_difference = 0
                        }
                    }

                  
                   
                    let circleRate;
                    if (data.curr_sale === 0) {
                        circleRate = 45
                    } else {
                        circleRate = (data.curr_margin / data.curr_sale * 100 / 2) + 45
                        if(circleRate < 8){circleRate = 8}
                    }

                    let oModel = {
                        "org_name": data.org_name,
                        "curr_sale": this.onFormatPerformance(data.curr_sale, 'billion'),
                        "curr_margin": this.onFormatPerformance(data.curr_margin, 'billion'),
                        "margin_rate": data.margin_rate,
                        "sale_contrast": data.yoy_sale_rate,
                        "margin_contrast": data.yoy_margin_rate,
                        "sale_type": sale_type,
                        "margin_type": margin_type,
                        "yoy_margin_rate": this.onFormatPerformance(data.yoy_margin_rate, 'percent'),
                        "yoy_margin_type": data.yoy_margin_rate >= 0 ? true : false,
                        "yoy_sale_rate": this.onFormatPerformance(data.yoy_sale_rate, 'percent'),
                        "yoy_sale_type": data.yoy_sale_rate >= 0 ? true : false,
                        "sale_size": sale_size,
                        "sale_size2": sale_size2,
                        "margin_size": margin_size,
                        "margin_size2": margin_size2,
                        "sale_target": this.onFormatPerformance(data.target_sale, 'billion'),
                        "sale_difference": this.onFormatPerformance(sale_difference, 'billion'),
                        "margin_target": this.onFormatPerformance(data.target_margin, 'billion'),
                        "margin_difference": this.onFormatPerformance(margin_difference, 'billion'),
                        "marginRate_target": this.onFormatPerformance(data.target_sale === 0 ? 0 : data.target_margin / data.target_sale * 100, 'percent2'),
                        "marginRate": this.onFormatPerformance(data.curr_sale === 0 ? 0 : data.curr_margin / data.curr_sale * 100, 'percent2'),
                        "marginRate_type": (data.curr_margin / data.curr_sale) >= 0 ? true : false,
                        "circleRate": this.onFormatPerformance(circleRate, 'percent2'),
                        "talkingRate": this.onFormatPerformance(circleRate - 8.2, 'percent2'),
                        "planRatio": this.onFormatPerformance(data.plan_ratio, 'percent2')
                    }

                    aTransData.push(oModel)
                }.bind(this)
            )

            //console.log(aTransData)
            return aTransData

        },

        _chartSetting2: function (aData) {
            let aModelData = [];

            for (let i = 0; i < aData.length; i++) {
                let oModel = {
                    "org_name": aData[i].org_name ? aData[i].org_name : aData[i].account_nm,
                    "target_sale": aData[i].forecast_value - aData[i].plan_ratio,
                    "curr_sale": aData[i].forecast_value,
                    "yoy_sale_rate": (aData[i].forecast_value - aData[i].yoy) === 0 ? 0 : aData[i].forecast_value / (aData[i].forecast_value - aData[i].yoy),
                    "last_sale": aData[i].forecast_value - aData[i].yoy,
                    "plan_ratio": (aData[i].forecast_value - aData[i].plan_ratio) === 0 ? 0 : aData[i].forecast_value / (aData[i].forecast_value - aData[i].plan_ratio),
                }
                aModelData.push(oModel)

            }

            //console.log(aModelData)

            let aTransData = [];
            aModelData.forEach(
                function (data) {
                    let sale_type, margin_type, marginrate_type, sale_size, sale_size2, sale_difference, margin_size, margin_size2, margin_difference, yoy_type;
                    if (data.curr_sale >= data.last_sale) {
                        sale_type = true
                        if (data.target_sale > 0) {
                            sale_size = data.curr_sale / data.target_sale * 100 + "%"
                            sale_size2 = (100 - (data.curr_sale / data.target_sale * 100)) + "%"
                            if (data.target_sale >= data.curr_sale) {
                                sale_difference = data.target_sale - data.curr_sale
                            } else {
                                sale_difference = 0
                            }

                        } else {
                            sale_size = "100%"
                            sale_size2 = "0%"
                            sale_difference = 0
                        }

                    } else {
                        sale_type = false
                        if (data.target_sale > 0) {
                            sale_size = data.curr_sale / data.target_sale * 100 + "%"
                            sale_size2 = (100 - (data.curr_sale / data.target_sale * 100) - data.last_sale / data.target_sale * 100) + "%"
                            if (data.target_sale >= data.curr_sale) {
                                sale_difference = data.target_sale - data.curr_sale
                            } else {
                                sale_difference = 0
                            }

                        } else {
                            sale_size = "100%"
                            sale_size2 = "0%"
                            sale_difference = 0
                        }
                    }





                    let oModel = {
                        "org_name": data.org_name,
                        "curr_sale": this.onFormatPerformance(data.curr_sale, 'billion'),
                        "sale_contrast": data.yoy_sale_rate,
                        "sale_type": sale_type,
                        "yoy_sale_rate": this.onFormatPerformance(data.yoy_sale_rate, 'percent'),
                        "yoy_sale_type": data.yoy_sale_rate >= 0 ? true : false,
                        "sale_size": sale_size,
                        "sale_size2": sale_size2,
                        "sale_target": this.onFormatPerformance(data.target_sale, 'billion'),
                        "sale_difference": this.onFormatPerformance(sale_difference, 'billion'),
                        "margin_difference": this.onFormatPerformance(margin_difference, 'billion'),
                        "planRatio": this.onFormatPerformance(data.plan_ratio, 'percent2')
                    }

                    aTransData.push(oModel)
                }.bind(this)
            )

            //console.log(aTransData)
            return aTransData

        },


        onFormatPerformance: function (iValue, sType) {
            if (!iValue) { iValue = 0 }

            // 단위 조정
            if (sType === "percent") {
                if (iValue < 0) { iValue = -iValue };
                var oNumberFormat = NumberFormat.getFloatInstance({
                    groupingEnabled: true,
                    groupingSeparator: ',',
                    groupingSize: 3,
                    decimals: 2,
                });
                return oNumberFormat.format(iValue) + "%";
            } else if (sType === "percent2") {
                if (iValue < 0) { iValue = -iValue };
                var oNumberFormat = NumberFormat.getFloatInstance({
                    groupingEnabled: true,
                    groupingSeparator: ',',
                    groupingSize: 3,
                    decimals: 1,
                });
                return oNumberFormat.format(iValue) + "%";
            } else if (sType === "tooltip") {
                var oNumberFormat = NumberFormat.getFloatInstance({
                    groupingEnabled: true,
                    groupingSeparator: ',',
                    groupingSize: 3,
                });
                return oNumberFormat.format(iValue);
            } else if (sType === "billion") {
                if (iValue >= 1000000000000) {
                    var oNumberFormat = NumberFormat.getFloatInstance({
                        groupingEnabled: true,
                        groupingSeparator: ',',
                        groupingSize: 3,
                        decimals: 1
                    });
                    return oNumberFormat.format(iValue / 1000000000000) + "조";

                } else if (iValue < 1000000000000 && iValue >= 100000000000) {
                    var oNumberFormat = NumberFormat.getFloatInstance({
                        groupingEnabled: true,
                        groupingSeparator: ',',
                        groupingSize: 3,
                        decimals: 1
                    });
                    return oNumberFormat.format(iValue / 100000000000) + "천억";
                } else if (iValue < 100000000000) {
                    var oNumberFormat = NumberFormat.getFloatInstance({
                        groupingEnabled: true,
                        groupingSeparator: ',',
                        groupingSize: 3,
                        decimals: 1
                    });
                    return oNumberFormat.format(iValue / 100000000) + "억";
                }
            };
        },







    });
});           