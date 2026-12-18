"use client";
import { useRouter } from "next/navigation";
import type { QuoteListItem } from "@/lib/quotes/queries";
import { SectionHeader } from "./SectionHeader";
import { kstDateHm } from "@/lib/format/kst";

const won = (s: string) => `${Number(s).toLocaleString("ko-KR")}원`;
// DB 시각은 UTC — 문자열을 그대로 자르면 9시간 이르게 보이므로 KST로 변환해 표기.
const dt = kstDateHm;

// 버전 이력 표 — 행 전체 클릭으로 ?v=<id> 전환(현재 표시 버전 강조). 발행본은 버전별 PDF 버튼.
export function VersionHistory({
  applicationId, quotes, currentQuoteId,
}: {
  applicationId: string;
  quotes: QuoteListItem[];
  currentQuoteId: string;
}) {
  const router = useRouter();
  return (
    <section className="rounded-lg border border-border/60 bg-surface p-5 shadow-sm">
      <SectionHeader title={`버전 이력 (${quotes.length}개 버전)`} meta="행을 클릭하면 해당 버전을 표시합니다" />
      <div className="overflow-hidden rounded-sm border border-border">
        <table className="w-full text-small">
          <thead className="bg-surface-2 text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">버전</th>
              <th className="px-3 py-2 text-left font-medium">견적번호</th>
              <th className="px-3 py-2 text-left font-medium">발급일시</th>
              <th className="px-3 py-2 text-right font-medium">합계금액 (VAT 별도)</th>
              <th className="px-3 py-2 text-left font-medium">상태</th>
              <th className="px-3 py-2 text-center font-medium">PDF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {quotes.map((q) => {
              const active = q.id === currentQuoteId;
              return (
                <tr
                  key={q.id}
                  onClick={() => router.push(`/admin/applications/${applicationId}?v=${q.id}`)}
                  className={`cursor-pointer ${active ? "bg-accent-soft" : "hover:bg-surface-2"}`}
                >
                  <td className="px-3 py-2 font-medium text-accent">v{q.version}{active ? " 현재" : ""}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-text">{q.quote_no}</td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted">{q.issued_at ? dt(q.issued_at) : dt(q.created_at)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums text-text">{won(q.supply_price)}</td>
                  <td className="px-3 py-2 text-muted">{q.status === "issued" ? "발행" : "임시"}</td>
                  <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    {q.pdf_url ? (
                      <a
                        href={`/admin/quotes/${q.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-sm border border-border px-2 py-1 text-micro font-medium text-accent hover:bg-surface-2"
                      >
                        PDF
                      </a>
                    ) : (
                      <span className="text-micro text-faint">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
