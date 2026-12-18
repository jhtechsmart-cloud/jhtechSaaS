import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { FakeMailSender } from "@jhtechsaas/shared";
import { ServiceReportSeed } from "./_service-report-test-seed";
import { processFeedbackNoticeJob } from "./feedback-notice";
import type { ApprovalNoticeOpts } from "./service-report-approval-notice";

// 통합 테스트 — 로컬 Supabase + FakeMailSender. 수정요청 알림 잡:
// new = 담당자(활성 + feedback.manage 명시 보유, 관리자 단독·비활성 제외)에게 / reply = 작성자에게.
// 발신자 = 작성자(new)·답변자(reply) 하이웍스 ID → 폴백 env. 이미 sent면 재발송 안 함.
const seed = new ServiceReportSeed("FEEDBACK_NOTICE_E2E", 7100000000);
const { supabase } = seed;
const EMAILS = {
  author: "fb-author@jhtech.test",
  mgr: "fb-mgr@jhtech.test",
  mgrOff: "fb-mgr-off@jhtech.test",
  admin: "fb-admin@jhtech.test",
} as const;
let AUTHOR = "";
let MGR = "";
const OPTS: ApprovalNoticeOpts = { adminBaseUrl: "https://admin.example.test" };

async function insertFeedback(): Promise<string> {
  const r = await seed.pg.query(
    "insert into public.feedback_requests (title, body, created_by) values ('견적 저장 오류', '멈춥니다', $1) returning id",
    [AUTHOR],
  );
  return r.rows[0].id as string;
}
async function logs(id: string) {
  const r = await seed.pg.query(
    "select to_email, status from public.email_log where feedback_id=$1 and kind='feedback_notice' order by to_email",
    [id],
  );
  return r.rows as { to_email: string; status: string }[];
}

describe("feedback_notice 잡(통합)", () => {
  beforeAll(async () => {
    await seed.connect();
    await seed.purgeUsers(Object.values(EMAILS));
    await seed.pg.query("delete from public.feedback_requests where title = '견적 저장 오류' and body = '멈춥니다'");
    AUTHOR = await seed.createUser(EMAILS.author);
    MGR = await seed.createUser(EMAILS.mgr);
    const OFF = await seed.createUser(EMAILS.mgrOff);
    const ADMIN = await seed.createUser(EMAILS.admin);
    await seed.pg.query("update public.profiles set name='홍영업', hiworks_user_id='hong' where id=$1", [AUTHOR]);
    await seed.pg.query("update public.profiles set permissions='{feedback.manage}', hiworks_user_id='mgr' where id=$1", [MGR]);
    await seed.pg.query("update public.profiles set permissions='{feedback.manage}', is_active=false where id=$1", [OFF]);
    await seed.pg.query("update public.profiles set permissions='{users.manage}' where id=$1", [ADMIN]);
  });
  afterAll(async () => {
    const ids = (await seed.pg.query("select id::text id from public.feedback_requests where created_by = $1", [AUTHOR])).rows.map((r) => r.id as string);
    await seed.pg.query("delete from public.email_log where feedback_id = any($1::uuid[])", [ids]);
    await seed.pg.query("delete from public.jobs where type='feedback_notice' and payload->>'feedback_id' = any($1::text[])", [ids]);
    await seed.pg.query("delete from public.feedback_requests where created_by = $1", [AUTHOR]);
    await seed.purgeUsers(Object.values(EMAILS));
    await seed.end();
  });
  let mail: FakeMailSender;
  beforeEach(() => {
    mail = new FakeMailSender();
  });

  test("new: 활성 담당자에게만(관리자·비활성 제외), 작성자 명의, 상세 링크, email_log sent", async () => {
    const id = await insertFeedback();
    await processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "new" }, mail, OPTS);
    expect(mail.sent.map((m) => m.to)).toEqual([EMAILS.mgr]);
    expect(mail.sent[0]!.fromUserId).toBe("hong");
    expect(mail.sent[0]!.subject).toBe("[수정요청] 견적 저장 오류 — 홍영업");
    expect(mail.sent[0]!.html).toContain(`https://admin.example.test/admin/feedback/${id}`);
    expect(await logs(id)).toEqual([{ to_email: EMAILS.mgr, status: "sent" }]);

    // 재시도(같은 잡 재실행)는 이미 받은 사람에게 다시 보내지 않는다
    const again = new FakeMailSender();
    await processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "new" }, again, OPTS);
    expect(again.sent).toHaveLength(0);
  });

  test("reply: 작성자에게 답변자 명의로", async () => {
    const id = await insertFeedback();
    await seed.pg.query(
      "update public.feedback_requests set reply='고쳤습니다', status='done', replied_by=$2 where id=$1",
      [id, MGR],
    );
    await processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "reply" }, mail, OPTS);
    expect(mail.sent.map((m) => m.to)).toEqual([EMAILS.author]);
    expect(mail.sent[0]!.fromUserId).toBe("mgr");
    expect(mail.sent[0]!.html).toContain("고쳤습니다");
  });

  test("발신자 하이웍스 ID가 없고 폴백도 없으면 실패(설정 누락 표면화), 폴백 있으면 그 명의", async () => {
    await seed.pg.query("update public.profiles set hiworks_user_id=null where id=$1", [AUTHOR]);
    const id = await insertFeedback();
    await expect(processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "new" }, mail, OPTS)).rejects.toThrow(/하이웍스/);
    await processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "new" }, mail, { ...OPTS, fallbackSenderId: "noti" });
    expect(mail.sent[0]!.fromUserId).toBe("noti");
    await seed.pg.query("update public.profiles set hiworks_user_id='hong' where id=$1", [AUTHOR]);
  });

  test("담당자가 한 명도 없으면 실패(조용한 성공 금지)", async () => {
    await seed.pg.query("update public.profiles set permissions='{}' where id=$1", [MGR]);
    const id = await insertFeedback();
    await expect(processFeedbackNoticeJob(supabase, { feedback_id: id, kind: "new" }, mail, OPTS)).rejects.toThrow(/담당자/);
    await seed.pg.query("update public.profiles set permissions='{feedback.manage}' where id=$1", [MGR]);
  });
});
