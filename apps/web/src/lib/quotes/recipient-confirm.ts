import { formatQuoteRecipient } from "@jhtechsaas/shared";

// 견적 발행 직전 수신처 확인 — 담당자·직책이 비면 "견적서에 이렇게 표시됩니다" 확인을 받는다.
// 표기 조합은 shared(formatQuoteRecipient)가 PDF와 같은 규칙으로 만든다. 여기는 팝업 문구·필요 여부만 결정(순수).
export interface RecipientConfirmInput {
  company: string;
  linked: boolean; // 연결 고객(company_id) 유무 — 없으면 PDF도 회사명만 나온다
  manager?: string | null;
  title?: string | null;
}

export interface RecipientConfirm {
  message: string; // 누락 사유 안내문
  company: string;
  contact: string | null; // 미리보기 담당자·직책(님 제외)
  linked: boolean;
}

/** 확인이 필요 없으면(담당자·직책 모두 있음) null. */
export function buildRecipientConfirm(input: RecipientConfirmInput): RecipientConfirm | null {
  // 미연결이면 워커가 담당자·직책을 읽지 못한다 → 입력값이 있어도 없는 것으로 본다
  const r = formatQuoteRecipient({
    company: input.company,
    manager: input.linked ? input.manager : null,
    title: input.linked ? input.title : null,
  });
  if (r.missing.length === 0) return null;
  let message: string;
  if (!input.linked) {
    message = "이 의뢰는 고객 정보와 연결되어 있지 않아 회사명만 표시됩니다.";
  } else {
    const what = r.missing.length === 2 ? "담당자 이름과 직책" : r.missing[0] === "manager" ? "담당자 이름" : "직책";
    message = `고객 정보에 ${what}이(가) 없습니다. 견적서에는 아래처럼 표시됩니다.`;
  }
  return { message, company: r.company, contact: r.contact, linked: input.linked };
}
