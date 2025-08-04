const cds = require('@sap/cds');

module.exports = class ComService extends cds.ApplicationService {
    init() {
        // 기존 스냅샷 생성 핸들러
        const create_snapshot = require('./create_snapshot');
        create_snapshot(this);

        // AI 컨텐츠 생성 핸들러 추가
        const generate_ai_content = require('./generate_ai_content');
        generate_ai_content(this);
    
        return super.init()
    }
}
