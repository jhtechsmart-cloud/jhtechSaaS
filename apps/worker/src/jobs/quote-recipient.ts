// 수신처 담당자·직책 결정(순수) — 고객 담당자 우선, 비면 의뢰 자체 이름으로 폴백(직책 null).
export function resolveRecipientContact(
  customer: { manager?: string | null; manager_title?: string | null } | null | undefined,
  applicationName: string | null | undefined,
): { recipientManager: string | null; recipientTitle: string | null } {
  const manager = customer?.manager?.trim();
  if (manager) return { recipientManager: manager, recipientTitle: customer?.manager_title?.trim() || null };
  const fallback = applicationName?.trim();
  return { recipientManager: fallback || null, recipientTitle: null };
}
