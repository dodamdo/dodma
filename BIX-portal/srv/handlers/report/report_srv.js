const cds = require('@sap/cds');

module.exports = class ComService extends cds.ApplicationService {
  init() {

    const create_snapshot = require('./create_snapshot');
    create_snapshot(this);

    return super.init()
  }
}
