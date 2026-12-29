import { expect, type Page } from "@playwright/test";

// 견적 화면 e2e 공용 — 견적 장비 입력이 '장비 선택 모달'뿐이라(직접입력 칸 제거) 카탈로그 장비를 시드하고 모달로 고른다.
const URL = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

export const QUOTE_EQ_NAME = "E2E_견적장비";

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

export async function deleteQuoteEquipment() {
  await rest(`equipment?name=eq.${encodeURIComponent(QUOTE_EQ_NAME)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
}

export async function seedQuoteEquipment() {
  await deleteQuoteEquipment();
  const res = await rest("equipment", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([{ name: QUOTE_EQ_NAME, base_price: 50_000_000, status: "active" }]),
  });
  if (!res.ok) throw new Error(`견적 e2e 장비 시드 실패: ${res.status} ${await res.text()}`);
}

/** "+ 장비 추가" → 모달에서 장비를 골라 새 줄을 만든다(빈 줄은 없다 — 빈 상태 버튼·목록 아래 링크 모두 같은 이름). */
export async function pickQuoteEquipment(page: Page, name = QUOTE_EQ_NAME) {
  await page.getByRole("button", { name: "+ 장비 추가" }).click();
  const picker = page.getByRole("dialog", { name: "장비 선택" });
  await picker.getByLabel("장비 검색").fill(name);
  await picker.getByRole("button", { name: `${name} 선택`, exact: true }).click();
  await expect(picker).toBeHidden();
}

/**
 * "발행하기" 클릭 — 수신처 담당자·직책이 비어 있으면 뜨는 "견적서 수신처 확인" 팝업에서 [이대로 발행]까지 누른다.
 * (e2e 시드 의뢰·수기 견적은 연결 고객이 없어 팝업이 뜬다. 안 뜨는 경우(담당자·직책 있음)도 통과한다.)
 */
export async function clickIssue(page: Page) {
  await page.getByRole("button", { name: "발행하기" }).click();
  const dlg = page.getByRole("dialog", { name: "견적서 수신처 확인" });
  const shown = await dlg.waitFor({ state: "visible", timeout: 3_000 }).then(() => true, () => false);
  if (shown) await dlg.getByRole("button", { name: "이대로 발행" }).click();
}
