// 계약서 PDF 버튼(표시 전용) — 준비 여부 폴링은 컨테이너(useContractPdfReady)에서 한 곳만 돈다.
// 링크는 클릭 시점에 서명URL을 발급하는 라우트(`?v=<계약서 id>`).
export function ContractPdfButton({
  applicationId, contractId, ready, timedOut,
}: { applicationId: string; contractId: string; ready: boolean; timedOut: boolean }) {
  if (ready) {
    return (
      <a
        href={`/admin/applications/${applicationId}/contract/pdf?v=${contractId}`}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-full bg-accent px-5 py-2 text-small font-semibold text-white"
        data-testid="contract-pdf-link"
      >
        계약서 PDF 보기
      </a>
    );
  }
  return (
    <span className="rounded-full border border-border bg-surface px-5 py-2 text-small text-muted" data-testid="contract-pdf-pending">
      {timedOut ? "PDF가 아직 없습니다 — 새로고침해 확인하세요" : "PDF 생성 중…"}
    </span>
  );
}
