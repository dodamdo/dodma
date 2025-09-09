module.exports = (srv) => {
    srv.on('execute_account_closing_confirm', async (req) => {

        /**
         * 메인 트랜젝션
         */
        const tx = cds.tx();
        
        // 서비스
        const db = await cds.connect.to('db');
        const common_version = db.entities('common').version;
        const common_interface_list_view = db.entities('common').interface_list_view;
        const common_interface_schedule = db.entities('common').interface_schedule;

        // Return 객체
        const oReturn = {
            code: "",
            message: ""
        }

        try {
            // P 버전 호출
            const ver_info = await SELECT.from(common_version).where({ tag: 'P' });
            if (ver_info.length > 1) throw new Error('마감 진행중 (P) 상태 버전 코드 다 건 존재!, common_version 테이블 확인 필요');
            if (ver_info.length === 0) throw new Error('마감 진행중 (P) 상태 버전 코드 부재!');

            // P 버전 인터페이스의 월간 스케줄 목록
            const interface_list = await SELECT.from(common_interface_list_view)
                .where({ ver: ver_info[0].ver, period: { "!=": 'custom' } })    // 일시적으로 custom 제외
                .orderBy("job_name");
            const interface_schedule = await SELECT.from(common_interface_schedule)
                .where({ period: 'monthly', use_yn: true })
                .orderBy("job_name");

            // P 버전의 모든 배치가 완료됐을 때
            if (JSON.stringify(interface_list.map(o => o.job_name)) !==
                JSON.stringify(interface_schedule.map(o => o.job_name))) {
                throw new Error('월마감 미완료상태. 마감불가');
            }

            await tx.run(UPDATE(common_version).set({ tag: 'O' }).where({ tag: 'C' }));
            await tx.run(UPDATE(common_version).set({ tag: 'C' }).where({ tag: 'P' }));
            tx.commit();

            oReturn.code = "ok";
            oReturn.message = `${ver_info[0].ver_no} : 회계마감 BIX 등록 완료`;

            // AI 월간 리포트 스냅샷 처리


            return oReturn;
        } catch (e) {

            oReturn.code = "error";
            oReturn.message = e.message;

            return oReturn;
        }
    })
}