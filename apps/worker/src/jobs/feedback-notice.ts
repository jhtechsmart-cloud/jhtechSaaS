import type { SupabaseClient } from "@supabase/supabase-js";
import { composeFeedbackNoticeEmail, type MailSender } from "@jhtechsaas/shared";
import type { ApprovalNoticeOpts } from "./service-report-approval-notice";

// 수정요청 알림 잡 — DB 트리거(feedback_requests_notify)가 등록.
//   new   = 새 요청 → 담당자(활성 + feedback.manage "명시" 보유 — 관리자 단독 계정은 제외, 사용자 결정)
//   reply = 답변 등록 → 작성자
// 발신자 = new는 작성자, reply는 답변자의 하이웍스 ID → 없으면 env 폴백(HIWORKS_NOTICE_FALLBACK_USER) → 없으면 실패.
// 멱등 = 같은 제목으로 이미 sent인 수신자는 건너뜀(재시도 중복 방지). 사내 알림이라 at-least-once 허용.

const str = (v: unknown): string => (typeof v === "string" ? v : "");

async function emailOf(supabase: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error) {
    console.error(`[worker] feedback_notice 이메일 조회 실패(건너뜀) profile=${id}: ${error.message}`);
    return null;
  }
  return data.user?.email?.trim() || null;
}

async function hiworksIdOf(supabase: SupabaseClient, id: string | null): Promise<string> {
  if (!id) return "";
  const { data } = await supabase.from("profiles").select("hiworks_user_id").eq("id", id).maybeSingle();
  return str((data as Record<string, unknown> | null)?.hiworks_user_id).trim();
}

async function managerEmails(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("is_active", true)
    .contains("permissions", ["feedback.manage"]);
  if (error) throw new Error(`수정요청 담당자 조회 실패: ${error.message}`);
  const out: string[] = [];
  for (const row of data ?? []) {
    const e = await emailOf(supabase, str((row as Record<string, unknown>).id));
    if (e) out.push(e);
  }
  return out.sort();
}

export async function processFeedbackNoticeJob(
  supabase: SupabaseClient,
  payload: Record<string, unknown>,
  mailSender: MailSender,
  opts: ApprovalNoticeOpts,
): Promise<void> {
  const id = str(payload.feedback_id);
  if (!id) throw new Error("payload.feedback_id 누락");
  const kind = str(payload.kind) === "reply" ? "reply" : "new";

  const { data: fb, error } = await supabase
    .from("feedback_requests")
    .select("id, title, body, status, reply, created_by, author_name, replied_by")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`수정요청 조회 실패: ${error.message}`);
  if (!fb) {
    console.log(`[worker] feedback_notice 스킵 — 요청 없음 id=${id}`);
    return;
  }
  const f = fb as Record<string, unknown>;
  if (kind === "reply" && !str(f.reply)) {
    console.log(`[worker] feedback_notice 스킵 — 답변이 비어 있음 id=${id}`);
    return;
  }

  let recipients: string[];
  if (kind === "new") {
    recipients = await managerEmails(supabase);
    if (recipients.length === 0) {
      throw new Error("수정요청 담당자(활성·이메일 보유·feedback.manage)가 없어 알림을 보낼 수 없습니다 — /admin/users에서 권한 확인");
    }
  } else {
    const authorId = str(f.created_by);
    const e = authorId ? await emailOf(supabase, authorId) : null;
    if (!e) {
      console.log(`[worker] feedback_notice 스킵 — 작성자 이메일 없음 id=${id}`);
      return;
    }
    recipients = [e];
  }

  const senderProfile = kind === "new" ? str(f.created_by) : str(f.replied_by);
  const fromUserId = (await hiworksIdOf(supabase, senderProfile || null)) || opts.fallbackSenderId || "";
  if (!fromUserId) {
    throw new Error("발신자 하이웍스 ID 없음 — 작성자/답변자 프로필 hiworks_user_id 또는 HIWORKS_NOTICE_FALLBACK_USER 설정 필요");
  }

  const { subject, html } = composeFeedbackNoticeEmail({
    kind,
    title: str(f.title),
    body: str(f.body),
    authorName: str(f.author_name),
    reply: str(f.reply) || null,
    status: str(f.status),
    detailUrl: `${opts.adminBaseUrl.replace(/\/+$/, "")}/admin/feedback/${id}`,
  });

  const { data: sentRows, error: sentErr } = await supabase
    .from("email_log")
    .select("to_email")
    .eq("feedback_id", id)
    .eq("kind", "feedback_notice")
    .eq("status", "sent")
    .eq("subject", subject);
  if (sentErr) throw new Error(`알림 발송 이력 조회 실패: ${sentErr.message}`);
  // 이력 대조는 new에만 — 답변 메일은 답변을 고칠 때마다(새 잡) 다시 가야 하고, 수신자가 1명이라 부분 실패 재발송 문제가 없다.
  const done = kind === "new" ? new Set((sentRows ?? []).map((r) => str((r as Record<string, unknown>).to_email))) : new Set<string>();

  const transient: string[] = [];
  for (const to of recipients) {
    if (done.has(to)) continue;
    const result = await mailSender.send({ fromUserId, to, cc: null, bcc: null, subject, html });
    console.log(`[worker] hiworks 응답(feedback_notice) id=${id} kind=${kind} to=${to} ok=${result.ok} raw=${JSON.stringify(result.raw)}`);
    const { error: logErr } = await supabase.from("email_log").insert({
      feedback_id: id,
      to_email: to,
      kind: "feedback_notice",
      subject,
      status: result.ok ? "sent" : "failed",
      sent_at: result.ok ? new Date().toISOString() : null,
      simulated: result.ok && result.simulated === true,
      error_msg: result.ok ? null : (result.error ?? "발송 실패").slice(0, 500),
    });
    if (logErr) throw new Error(`email_log 기록 실패: ${logErr.message}`);
    if (!result.ok && !result.permanent) transient.push(`${to}: ${result.error ?? "?"}`);
  }
  if (transient.length > 0) throw new Error(`수정요청 알림 일시 실패 ${transient.length}건: ${transient.join("; ")}`);
}
