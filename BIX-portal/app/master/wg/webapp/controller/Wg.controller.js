sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "bix/common/library/customDialog/OrgSingleSelect",
    "sap/m/MessageToast",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/ui/core/Fragment",
    "bix/common/library/control/Modules",
  ], (Controller, JSONModel, OrgSingleSelect, MessageToast, Filter, FilterOperator, Fragment, Module) => {
    "use strict";
  
    return Controller.extend("bix.master.wg.controller.Wg", {
        onInit() {
            const myRoute = this.getOwnerComponent().getRouter().getRoute("RouteWg");
            myRoute.attachPatternMatched(this.onMyRoutePatternMatched, this);
        },

        onMyRoutePatternMatched: function () {

        },

    });
});