import { NextResponse } from "next/server";
import { z } from "zod";
import { requireQuotePdfRead } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// 계약서 PDF 열람 — 클릭 시점에 서명URL을 새로 발급해 리다이렉트(만료 박제 방지).
// `?v=<계약서 id>`로 버전 지정, 없으면 최신 발행본. 행 스코프·버킷 정책은 RLS가 한 번 더 막는다.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const access = await requireQuotePdfRead();
  if (access.status === "forbidden") return new Response("권한이 없습니다", { status: 403 });

  const { id } = await ctx.params;
  if (!z.guid().safeParse(id).success) return new Response("잘못된 요청입니다", { status: 400 });
  const v = new URL(req.url).searchParams.get("v");
  if (v !== null && !z.guid().safeParse(v).success) return new Response("잘못된 요청입니다", { status: 400 });

  const supabase = await createSupabaseServerClient();
  let q = supabase
    .from("supply_contracts")
    .select("pdf_url, status")
    .eq("application_id", id)
    .eq("status", "issued");
  q = v ? q.eq("id", v) : q.order("version", { ascending: false });
  const { data: row, error } = await q.limit(1).maybeSingle();
  if (error) console.error("[supply-contracts.pdfRoute]", error);
  if (!row || row.status !== "issued" || !row.pdf_url) {
    return new Response("계약서 PDF가 아직 없습니다", { status: 404 });
  }

  const { data, error: signErr } = await supabase.storage.from("supply-contracts").createSignedUrl(row.pdf_url, 600);
  if (signErr || !data?.signedUrl) {
    console.error("[supply-contracts.pdfRoute] 서명URL 생성 실패", signErr);
    return new Response("PDF 링크 생성에 실패했습니다", { status: 500 });
  }
  return NextResponse.redirect(data.signedUrl);
}
