import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FeedbackStatusKey } from "./logic";

// 수정요청 조회 — 세션 클라(RLS: 작성자 본인 글 + 담당자 전체). 담당자 여부는 호출자가 판정해 목록 범위를 정한다.

export interface FeedbackListItem {
  id: string;
  title: string;
  status: FeedbackStatusKey;
  author_name: string | null;
  created_by: string | null;
  created_at: string;
  replied_at: string | null;
  photo_count: number;
}

export interface FeedbackDetail extends FeedbackListItem {
  body: string;
  reply: string | null;
  replier_name: string | null;
  photo_urls: string[];
}

type Row = {
  id: string;
  title: string;
  status: FeedbackStatusKey;
  author_name: string | null;
  created_by: string | null;
  created_at: string;
  replied_at: string | null;
  photos: string[] | null;
};

const toItem = (r: Row): FeedbackListItem => ({
  id: r.id,
  title: r.title,
  status: r.status,
  author_name: r.author_name,
  created_by: r.created_by,
  created_at: r.created_at,
  replied_at: r.replied_at,
  photo_count: r.photos?.length ?? 0,
});

// 목록 — 담당자가 아니면 본인 글만(RLS도 같지만 명시 필터로 의도를 고정). 최신 300건.
export async function listFeedback(userId: string, manager: boolean): Promise<FeedbackListItem[]> {
  const supabase = await createSupabaseServerClient();
  let q = supabase
    .from("feedback_requests")
    .select("id,title,status,author_name,created_by,created_at,replied_at,photos")
    .order("created_at", { ascending: false })
    .limit(300);
  if (!manager) q = q.eq("created_by", userId);
  const { data, error } = await q;
  if (error) {
    console.error("[feedback.list]", error);
    return [];
  }
  return ((data ?? []) as Row[]).map(toItem);
}

export async function getFeedback(id: string): Promise<FeedbackDetail | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("feedback_requests")
    .select("id,title,body,status,reply,replied_by,replied_at,author_name,created_by,created_at,photos")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[feedback.get]", error);
    return null;
  }
  if (!data) return null;
  const r = data as Row & { body: string; reply: string | null; replied_by: string | null };
  let replierName: string | null = null;
  if (r.replied_by) {
    const { data: p } = await supabase.from("profiles").select("name").eq("id", r.replied_by).maybeSingle();
    replierName = (p as { name?: string | null } | null)?.name ?? null;
  }
  let photoUrls: string[] = [];
  if (r.photos?.length) {
    const { data: signed } = await supabase.storage.from("feedback-photos").createSignedUrls(r.photos, 3600);
    photoUrls = (signed ?? []).map((s) => s.signedUrl).filter((u): u is string => Boolean(u));
  }
  return { ...toItem(r), body: r.body, reply: r.reply, replier_name: replierName, photo_urls: photoUrls };
}

// 사이드바 배지 — 담당자에게 아직 완료되지 않은 요청 수.
export async function countOpenFeedback(): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("feedback_requests")
    .select("id", { count: "exact", head: true })
    .neq("status", "done");
  if (error) return 0;
  return count ?? 0;
}
