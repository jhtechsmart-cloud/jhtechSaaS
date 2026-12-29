// 견적서 수신처 표기 조합 — 견적서 PDF(워커)와 발행 전 확인 팝업(웹)이 공용으로 쓴다.
// 표기 = 회사명 + [담당자·직책 중 비어있지 않은 것을 공백으로 이은 값]+"님" + "귀하". 여기서는 contact(님 제외)까지만 만든다.
export interface QuoteRecipientInput {
  company: string;
  manager?: string | null;
  title?: string | null;
}

export interface QuoteRecipientFormat {
  company: string;
  contact: string | null; // 비어있지 않은 담당자·직책을 공백으로 이은 값(없으면 null). 값은 원문 그대로(이스케이프는 호출부)
  missing: ("manager" | "title")[]; // 비어 있는 항목
}

const filled = (s: string | null | undefined): s is string => !!s && s.trim() !== "";

export function formatQuoteRecipient(input: QuoteRecipientInput): QuoteRecipientFormat {
  const parts = [input.manager, input.title].filter(filled);
  const missing: ("manager" | "title")[] = [];
  if (!filled(input.manager)) missing.push("manager");
  if (!filled(input.title)) missing.push("title");
  return { company: input.company, contact: parts.length > 0 ? parts.join(" ") : null, missing };
}
