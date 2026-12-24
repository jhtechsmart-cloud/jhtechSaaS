import { test, expect } from "@playwright/test";

// 고객 상세 > 보유장비 탭의 "+ 장비 추가" — 페이지 이동 없이 장비 선택 모달 → 정보 입력 → 저장 → 목록 즉시 반영.
// (과거엔 수정 화면으로 이동해 다시 추가해야 했고, 상대경로 "./edit" 오류 회귀도 있었다.)
const SB = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const CO = `E2E보유장비버튼-${Date.now()}`;
const EQ = "E2E_보유장비추가";

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

test.describe("고객 상세 — 보유장비 추가 모달", () => {
  let companyId = "";

  test.beforeAll(async () => {
    const r = await rest("companies", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([{ name: CO }]) });
    if (!r.ok) throw new Error(`companies 시드 실패: ${r.status} ${await r.text()}`);
    companyId = ((await r.json()) as { id: string }[])[0].id;
    await rest(`equipment?name=eq.${encodeURIComponent(EQ)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
    const e = await rest("equipment", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify([{ name: EQ, base_price: 1, status: "active" }]) });
    if (!e.ok) throw new Error(`equipment 시드 실패: ${e.status} ${await e.text()}`);
  });

  test.afterAll(async () => {
    if (companyId) await rest(`companies?id=eq.${companyId}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    await rest(`equipment?name=eq.${encodeURIComponent(EQ)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
  });

  test("장비 0건 고객에서 '+ 장비 추가' → 모달 선택 → 정보 입력 → 저장 → 목록 반영(이동 없음)", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("이메일").fill(ADMIN_EMAIL);
    await page.getByLabel("비밀번호").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "로그인" }).click();
    await page.waitForURL(/\/admin\//, { timeout: 20_000 });

    const url = `/admin/customers/${companyId}?tab=equipment`;
    await page.goto(url);
    await page.getByRole("button", { name: "+ 장비 추가" }).click();

    // 1단계: 장비 선택 모달(검색 → [선택])
    const picker = page.getByRole("dialog", { name: "장비 선택" });
    await picker.getByLabel("장비 검색").fill(EQ);
    await picker.getByRole("button", { name: `${EQ} 선택`, exact: true }).click();

    // 2단계: 추가정보 입력 → 저장
    const form = page.getByRole("dialog", { name: "보유장비 정보 입력" });
    await expect(form.getByText(EQ)).toBeVisible();
    await form.getByLabel("일련번호 (S/N)").fill("SN-E2E-1");
    await form.getByLabel("설치일 (보증 시작일)").fill("2026-12-24");
    await form.getByRole("button", { name: "저장" }).click();
    await expect(form).toBeHidden({ timeout: 15_000 });

    // 페이지 이동 없이 목록에 반영
    await expect(page).toHaveURL(new RegExp(`/admin/customers/${companyId}`));
    await expect(page).not.toHaveURL(/\/edit/);
    await expect(page.getByText(EQ).first()).toBeVisible();
    await expect(page.getByText("S/N SN-E2E-1")).toBeVisible();
    await expect(page.getByText("2026-12-24")).toBeVisible();
  });
});
