sap.ui.define([
  "bix/main/controller/BaseController",
  "sap/m/MessageToast",
  "sap/m/MessageBox",
  "sap/ui/model/resource/ResourceModel",
  "sap/ui/model/json/JSONModel",
  "sap/ui/core/Fragment",
  "sap/m/Popover",
  "sap/m/Button",
  "sap/m/library",
  "sap/ui/model/Filter",
  "sap/ui/model/FilterOperator",
  "sap/ui/core/Component",
  "sap/ui/core/ComponentContainer",
  "sap/ui/core/EventBus",
  "sap/ui/core/routing/HashChanger",
  "bix/common/library/control/Modules",
  "sap/f/library",
  "bix/main/util/SessionTimeoutHandler",
  "sap/ui/core/Element"
], (BaseController, MessageToast, MessageBox, ResourceModel, JSONModel, Fragment,
  Popover, Button, library, Filter, FilterOperator, Component, ComponentContainer, EventBus,
  HashChanger, Modules, fioriLibrary, SessionTimeoutHandler, Element) => {
  "use strict";
  let LayoutType = fioriLibrary.LayoutType;
  let ButtonType = library.ButtonType,
    PlacementType = library.PlacementType;

  return BaseController.extend("bix.main.controller.App", {
    _oEventBus: EventBus.getInstance(),

    onInit() {

      SessionTimeoutHandler.init(this);

      this.oFCL = this.byId("fcl");
      this.onSetting();
      this.getView().setModel(new JSONModel({
        sideVisible: false
      }), "menuStr")
      Modules.init(this.getOwnerComponent().getModel("main_menuModel"))
      this.getView().setModel(new JSONModel({
        layout: LayoutType.MidColumnFullScreen
      }), "mainControl");

      this.getOwnerComponent().getRouter().attachRouteMatched(this._setTopIconBarSelection, this)
      this._oEventBus.subscribe("mainApp", "topIcon", this._setTopIconBarSelection, this);
      this._oEventBus.subscribe("mainApp", "chatBotBtn", this.onExpandAI_Area, this);
      // this._oEventBus.subscribe("mainApp", "busy", this._setBusyControl, this);  

      // 대시보드 권한이 없을 때 실적 PL로 이동
      if (!this.getOwnerComponent().getRouter().getRoute("Route.common.dashboard")) {
        this.getOwnerComponent().getRouter().navTo("Route.pl.overview");
      }

      
    },

    _setTopIconBarSelection() {
      const oTopIconBar = this.byId("iconTab");
      let sPath = window.location.hash.split('/');
      let menuId = '';
      if (sPath.length > 4 && (sPath[4] === 'plan' || sPath[4] === 'actual')) {
        menuId = this.getOwnerComponent().getModel("main_menuModel")?.getData()?.find(o => o.category === sPath[1] && o.code === sPath[2].replace('&', '') && o.page_path === sPath[4])?.ID;
      } else if (sPath.length > 2) {
        menuId = this.getOwnerComponent().getModel("main_menuModel")?.getData()?.find(o => o.Child?.find(o => o.category === sPath[1] && o.code === sPath[2].replace('&', '')))?.ID;
      }

      if (menuId) {
        oTopIconBar.setSelectedKey(menuId);
      }
      else {
        oTopIconBar.setSelectedKey(null);
      };

    },

    /**
     * 전역 로딩 처리
     */
    _setBusyControl(sChannel, sEvent, oData) {
      if (oData.loaded) {
        this.oFCL.setBusy(false);
      }
    },

    /**
     * 로그아웃 처리
     */
    doLogout() {
      window.location.replace('/logout');
    },

    onBeforeRendering() {
      const oMenuModel = this.getOwnerComponent().getModel("main_menuModel").getProperty("/");
      //logo에 dashboard 주소 입력
      this.byId("logo").getCustomData()[0].setValue(oMenuModel[0].ID)


      // const sHash = sap.ui.core.routing.HashChanger.getInstance().getHash(); // 원본
      const sHash = this.oRouter.getHashChanger().getHash(); // 딥링크 에러때문에 임시 변수 설정

      // 화면 랜더링 전 busy 처리
      // this.oFCL.setBusy(true);

      // sap.ui.getCore().applyTheme("bix_theme");

      // 사이드 메뉴 구성 group 혼용 위해 커스텀 
      const oNavList = this.byId("navList");
      // oNavList.addItem(
      //   new sap.tnt.NavigationListItem({
      //     text: "대시보드",
      //     icon: "sap-icon://home",
      //     key: "home",
      //     select: ()=>{ this.onPressHome(); }
      //   })
      // )
      let index = 0;
      if (Object.keys(oMenuModel).length === 0) return;
      for (const topMenu of oMenuModel) {
        if (topMenu.isApp === 'none' && topMenu.use_yn) {
          oNavList.addItem(
            new sap.tnt.NavigationListGroup({
              hasExpander: true,
              text: {
                path: `main_menuModel>/${index}/name`,
                // path: `main_menuModel>/${index}/i18nTitle_i18nKey`,
                // formatter: (sTitle) => {
                //   let sI18nTitle = this.oBundle.getText(sTitle);
                //   return sI18nTitle;
                // },
              },
              key: { path: `main_menuModel>/${index}/ID` },
              items: {
                path: `main_menuModel>/${index}/Child`,
                filters: [
                  new Filter({
                    path: 'use_yn', operator: FilterOperator.EQ, value1: true
                  })
                ],
                template: new sap.tnt.NavigationListItem({
                  text: {
                    path: 'main_menuModel>name',
                    // path: 'main_menuModel>i18nTitle_i18nKey',
                    // formatter: (sTitle) => {
                    //   let sI18nTitle = "- " + this.oBundle.getText(sTitle);
                    //   return sI18nTitle;
                    // }
                  },
                  // icon: { path: 'main_menuModel>iconSrc'},
                  key: { path: 'main_menuModel>ID' },
                  select: ($event) => { this.onNavToApp($event); }
                })
              }
            })
          )
        } else if (topMenu.isApp === 'main' && topMenu.use_yn) {
          oNavList.addItem(
            new sap.tnt.NavigationListItem({
              text: {
                path: `main_menuModel>/${index}/name`
                // path: `main_menuModel>/${index}/i18nTitle_i18nKey`,
                // formatter: (sTitle) => {
                //   let sI18nTitle = this.oBundle.getText(sTitle);
                //   return sI18nTitle;
                // },
              },
              key: { path: `main_menuModel>/${index}/ID` },
              select: ($event) => { this.onNavToApp($event) },
            })
            // new sap.tnt.NavigationList({
            //   items: {
            //     path: 'main_menuModel>/${index}',
            //     template: new sap.tnt.NavigationListItem({
            //       text: {
            //         path: `i18nTitle_i18nKey`,
            //         formatter: (sTitle) =>  this.oBundle.getText(sTitle)
            //       },
            //       key: '{ID}',
            //       select : ($event) => { this.onNavToApp($event) }
            //     })
            //   }
            // })
          )
        }
        index++;
      }
    },

    onAfterRendering() {
      this.byId("fcl").getDomRef().addEventListener("click", this._onDocumnetClick.bind(this))
      // 화면 랜더링 실패 시 메시지 처리 & busy 해제
      // const oLoadFailed = setTimeout((() => {
      //   // MessageBox.error("화면호출 실패"); // busy 컨트롤 일괄 적용 후 메시지 처리
      //   this.oFCL.setBusy(false);
      // }).bind(this), 5000);
      // 랜더링 완료 후 해제
      // this._oEventBus.subscribe("mainApp", "busy", ({ }, { }, oData) => {
      //   if (oData.loaded) {
      //     clearTimeout(oLoadFailed);
      //   }
      // }, this);

      /**
       * mouse over 이벤트
       */

      const oIconHeader = this.byId("iconTab");
      const oDomRef = oIconHeader.getDomRef();

      // const oMenuModel = this.getOwnerComponent().getModel("main_menuModel").getProperty("/");
      // const oFolder = oMenuModel.filter(o => o.isApp === 'none');
      // const oApp = oMenuModel.filter(o => o.isApp !== 'none');

      // oFolder.forEach((item) => {
      //   const oItem = oIconHeader.getItems().find(o => o.getKey() === item.ID);
      //   oItem.getDomRef().addEventListener("mouseenter", () => {
      //     oIconHeader.setSelectedKey(item.ID);
      //     oIconHeader.fireSelect({ item: oItem, key: item.ID });
      //   });
      // });

      // oApp.forEach((item) => {
      //   const oItem = oIconHeader.getItems().find(o => o.getKey() === item.ID);
      //   oItem.getDomRef().addEventListener("mouseenter", () => {
      //     oIconHeader.setSelectedKey(item.ID);
      //     if(this._pPopover) this._pPopover.then((oPopover)=>{oPopover.close()});
      //   });
      // });

      oDomRef.addEventListener("mouseleave", () => {
        this._setTopIconBarSelection();
      });

    },

    onPressHome() {
      this.oRouter.navTo("RouteHome", {}, { "bix.admin.menu": { route: "Detail" } })
      let sSelectedKey = this.getOwnerComponent().getModel("main_menuModel").getProperty("/")[0].ID;
      this.getOwnerComponent().getModel("tabState").setProperty("/selectedTab", sSelectedKey);
    },

    onPressPersonal(oEvent) {
      let oPopover = new Popover({
        showHeader: false,
        placement: PlacementType.Bottom,
        content: [
          new Button({
            text: "SAP_HORIZON 테마",
            press: () => {
              sap.ui.getCore().applyTheme("sap_horizon");
            }
          }),
          new Button({
            text: "BIX_THEME 테마",
            press: () => {
              sap.ui.getCore().applyTheme("bix_theme");
            }
          }),
          new Button({
            text: 'Feedback',
            press: function () { this.getOwnerComponent().getRouter().navTo("menu") }.bind(this),
            type: ButtonType.Transparent
          }),
          new Button({
            text: 'Help',
            press: function () { this.getOwnerComponent().getRouter().navTo("code") }.bind(this),
            type: ButtonType.Transparent
          }),
          new Button({
            text: 'Logout',
            type: ButtonType.Transparent
          })
        ]
      }).addStyleClass('sapMOTAPopover sapTntToolHeaderPopover');

      oPopover.openBy(oEvent.getSource());
    },

    onSideNavButtonPress(oEvent) {
      // let oToolPage = this.byId("toolPage");
      // let bSideExpanded = oToolPage.getSideExpanded();

      // this._setToggleButtonTooltip(bSideExpanded, oEvent.getSource());

      // oToolPage.setSideExpanded(!oToolPage.getSideExpanded());

      let oSplitApp = this.byId("app");
      let oMenuTree = oSplitApp.getMasterPages()[0].getPages()[0].getContent()[0].getContent()[0];

      oSplitApp.showMaster();
      oMenuTree.collapseAll();

      if (oSplitApp.isMasterShown()) {
        oSplitApp.hideMaster();
      } else {
        oSplitApp.showMaster();
        oMenuTree.expandToLevel(4);
      }

    },

    _setToggleButtonTooltip(bLarge, oBtn) {
      const oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
      const sExpandMsg = oBundle.getText("p_t_sideNavBtn", [oBundle.getText("p_t_expand")]);
      const sCollapseMsg = oBundle.getText("p_t_sideNavBtn", [oBundle.getText("p_t_collapse")]);

      if (bLarge) {
        oBtn.setTooltip(sExpandMsg);
      } else {
        oBtn.setTooltip(sCollapseMsg);
      }
    },

    /**
     * 사이드 메뉴클릭 이동 이벤트 메소드
     * @param {sideNavItem} oEvent 
     */
    onSideMenuSelect(oEvent) {
      const sMenuKey = oEvent.getParameter("item").getKey();
      const sMsg = this.oBundle.getText("p_m_menuClick", [oEvent.getParameter("item").getText()]);
      MessageToast.show(sMsg);
      if (typeof sMenuKey === 'string' && sMenuKey.length > 0) {
        this.oRouter.navTo(sMenuKey);
      }
    },

    /**
     * 사이드 메뉴 닫기 버튼 (App.view.xml)
     */
    onCloseSideMenu(oEvent) {
      const oModel = this.getView().getModel("menuStr");
      const bFlag = this.getView().getModel("menuStr").getProperty("/sideVisible");
      if (!bFlag) return;
      oModel.setProperty("/sideVisible", false);
    },
    _onDocumnetClick(oEvent) {
      const bFlag = this.getView().getModel("menuStr").getProperty("/sideVisible");
      if (!bFlag) return;
      this.getView().getModel("menuStr").setProperty("/sideVisible", false);
    },
    onExit() {
      document.removeEventListener("click", this._onDocumnetClick.bind(this));
    },
    /**
     * 사이드 메뉴리스트 바로가기 이벤트 메소드
     */
    onClickTopMenu(oEvent) {
      const sKey = oEvent.getParameter("item").getKey();
      if (sKey === "home") {
        this.onPressHome();
        return;
      }
      let oSplitApp = this.byId("app");
      let oMenuTree = oSplitApp.getMasterPages()[0].getPages()[0].getContent()[0].getContent()[0],
        oBinding = oMenuTree.getBinding("items");
      let aFilters = [
        new Filter({
          path: "use_yn",
          operator: FilterOperator.EQ,
          value1: true
        })
      ];
      oBinding.filter(aFilters);

      let aItems = oMenuTree.getItems();

      // oSplitApp.showMaster();
      oMenuTree.collapseAll();

      const iBeforeCount = oMenuTree.getItems().length;

      if (aItems.length > 0) {
        for (let i = 0; i < aItems.length; i++) {
          let sPath = aItems[i].getBindingContextPath();
          let oData = this.getOwnerComponent().getModel("main_menuModel").getProperty(sPath);
          if (oData.ID === sKey) {
            oMenuTree.expand(i);
            for (let j = 0; j < oMenuTree.getItems().length - iBeforeCount; j++) {
              let iNextIndex = i + j + 1;
              oMenuTree.expand(iNextIndex);
            }
            return;
          }
        }
      }
    },

    /**
     * 상단 메뉴검색 제안목록 메소드
     */
    onSuggest(oEvent) {
      this.oSF = oEvent.getSource();
      var sValue = oEvent.getParameter("suggestValue"),
        aFilters = [];
      if (sValue) {
        aFilters = [
          new Filter([
            new Filter("name", function (sText) {
              return (sText || "").toUpperCase().indexOf(sValue.toUpperCase()) > -1;
            }),
            new Filter("description", function (sDes) {
              return (sDes || "").toUpperCase().indexOf(sValue.toUpperCase()) > -1;
            })
          ], false)
        ];
      }

      this.oSF.getBinding("suggestionItems").filter(aFilters);
      this.oSF.suggest();
    },

    _openSideMenuPopover(sKey, sNowHash) {      
      let oView = this.getView();
      let oPin = this.byId("pinBox");
      let bInit = false;
      if (!this._pPopover) {
        this._pPopover = Fragment.load({
          id: oView.getId(),
          name: "bix.main.view.SideMenu",
          controller: this
        }).then(function (oPopover) {
          oView.addDependent(oPopover);
          return oPopover;
        });

        bInit = true;
      }
      

      this._pPopover.then(function (oPopover) {
        const oTree = oPopover.getContent()[0].getItems()[0];
        // hash에 해당하는 id 찾아 클래스 지정
        oTree.collapseAll();

        //icon 초기화
        for(let i = 0; i < oTree.getItems().length; i++){
          //icon setting
          let aItems = oTree.getItems()[i].getAggregation("content")[0].getItems()
          let otargetIcon = aItems[aItems.length-1]
          otargetIcon.setSrc("sap-icon://navigation-right-arrow")
        }

        let oItem = oTree.getItems().find(o => o.getContent()[0].getItems()[1].getCustomData()[0].getValue() === sKey);        
        const oIndex = oTree.indexOfItem(oItem);

        if (oIndex) {
          oTree.expand(oIndex);
          //icon setting
          let aItems = oTree.getItems()[oIndex].getAggregation("content")[0].getItems()
          let otargetIcon = aItems[aItems.length-1]
          otargetIcon.setSrc("sap-icon://navigation-down-arrow")

          // class add
          oTree.getItems().forEach((oItem)=>{
            oItem.removeStyleClass('sideMenu-select')
          })
          oTree.getItems().forEach((oItem)=>{
            if(oItem.getBindingContext("main_menuModel").getObject().page_path !== sNowHash){
              if(oItem.getBindingContext("main_menuModel").getObject().code === sNowHash){            
                oItem.addStyleClass('sideMenu-select')
              }
            } else {
              oItem.addStyleClass('sideMenu-select')
            }
          })
        } 

        oPopover.openBy(oPin);
        // if (bInit) oPopover.getDomRef().addEventListener("mouseleave", () => { oPopover.close() });
      }.bind(this));
    },
    
    onPressSideMenu: function (oEvent) {
      this._pPopover.then(function (oPopover) {
        
        const oTree = oPopover.getContent()[0].getItems()[0];
        let oCurrentItem = oEvent.getParameter("listItem");

        let oIndex = oTree.indexOfItem(oCurrentItem);
        let aItems = oTree.getItems()[oIndex].getAggregation("content")[0].getItems()
        let otargetIcon = aItems[aItems.length-1]

        // hash에서 code 추출
        let sHash = hasher.getHash()
        let aHash = sHash.split("/")
        if(aHash[0]==='pl'){
          sHash = aHash[3]          
        } else {
          sHash = aHash[aHash.length-1]
        }
        if(sHash === '')sHash = 'dashboard'

        if (oEvent.getParameter("listItem").getExpanded()) {
          oTree.collapse(oIndex)          
          otargetIcon.setSrc("sap-icon://navigation-right-arrow")
        } else {
          oTree.expand(oIndex)
          // icon setting
          otargetIcon.setSrc("sap-icon://navigation-down-arrow")

        }

        // 현재 페이지 class add
          oTree.getItems().forEach((oItem)=>{
            oItem.removeStyleClass('sideMenu-select')
          })
          oTree.getItems().forEach((oItem)=>{
            if(oItem.getBindingContext("main_menuModel").getObject().page_path !== sHash){
              if(oItem.getBindingContext("main_menuModel").getObject().code === sHash){            
                oItem.addStyleClass('sideMenu-select')
              }
            } else {
              oItem.addStyleClass('sideMenu-select')
            }
          })

          if(oEvent.getParameter("listItem").getBindingContext("main_menuModel").getObject().isApp !== "none"){
            oCurrentItem.getContent()[0].getItems()[1].fireTitlePress()
          }
      })  
    },
    
    _navToDirect(oMenuModel, sKey) {
      let oInfo, sCode, sRouteName, sTargetName;
      let oComponentTargetInfo = {};

      oInfo = oMenuModel.find(o => o.ID === sKey);

      if (oInfo) {
        oInfo = oInfo;
        sCode = oInfo.code;
        sRouteName = "Route." + oInfo.category + "." + oInfo.code;
        sTargetName = "Target." + oInfo.category + "." + oInfo.code;
      } else {
        for (const menu of oMenuModel) {
          if (menu.Child && menu.Child.length > 1 && menu.Child.find(o => o.ID === sKey)) {
            oInfo = menu.Child.find(o => o.ID === sKey);
            sCode = oInfo.code;
            sRouteName = "Route." + oInfo.category + "." + oInfo.code;
            sTargetName = "Target." + oInfo.category + "." + oInfo.code;
          }
        }
      }

      if (oInfo.route) {
        oComponentTargetInfo = { [sTargetName]: { route: oInfo.route } }
      }
      if (oInfo.page_path) {
        let sRoute = "";
        if (oInfo.page_path === "actual") sRoute = "RouteActual";
        if (oInfo.page_path === "plan") sRoute = "RoutePlan";
        oComponentTargetInfo = { [sTargetName]: { route: sRoute } };
      }

      if (sCode) {
        this.getOwnerComponent().getRouter().navTo(sRouteName, {}, oComponentTargetInfo);
      }

      this._setTopIconBarSelection();
    },

    onNavToApp(oEvent) {
      const sKey = oEvent.getParameter("item")?.getKey() || oEvent.getSource().getCustomData()[0].getValue();
      const oMenuModel = this.getOwnerComponent().getModel("main_menuModel").getProperty("/");
      const oInfo = oMenuModel.find(o => o.ID === sKey);      

      // hash에서 code 추출
      let sHash = hasher.getHash()
      let aHash = sHash.split("/")
      if(aHash[0]==='pl'){
        sHash = aHash[3]          
      } else {
        sHash = aHash[aHash.length-1]
      }
      if(sHash === '')sHash = 'dashboard'
      

      if (!oInfo || oInfo.isApp !== 'none') {
        this._navToDirect(oMenuModel, sKey);
        if (this._pPopover) {
          this._pPopover.then(function (oPopover) {
            oPopover.close();
          });
        }
      } else if (oInfo.isApp === 'none') {

        this._openSideMenuPopover(sKey, sHash);
        
      }
    },

    onExpandAI_Area() {
      let oFCL = this.byId("fcl");

      if (oFCL.getLayout().toLowerCase().includes('twocolumn')) {
        this.getView().getModel("mainControl").setProperty("/layout", sap.f.LayoutType.MidColumnFullScreen);
      } else {
        this.getView().getModel("mainControl").setProperty("/layout", sap.f.LayoutType.TwoColumnsMidExpanded);
      }
    },

    /**
     * formatter 함수, [모듈화] 예정
     * @param {*} sTitle 
     * @returns 
     */
    formatI18nMenuTitle(sTitle) {
      let sI18nTitle = this.oBundle.getText(sTitle);
      return sI18nTitle;
    },

    // 메뉴전체보기 이벤트
    onViewAllMenu: function () {
      if (this.oDialog) {
        this.oDialog.open();
      } else {
        // Fragment 호출
        this.loadFragment({
            id: "allMenuDialog",
            name: `bix.main.view.AllMenu`,
            controller: this,
        }).then((oDialog) => {
          this.oDialog = oDialog;
          oDialog.open();
          oDialog.addStyleClass("openState")
        })
      }
    },
  });
});