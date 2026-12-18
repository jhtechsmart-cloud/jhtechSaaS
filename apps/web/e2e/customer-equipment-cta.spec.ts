import { test, expect } from "@playwright/test";

// 회귀 가드: 고객 상세 > 보유장비 탭(장비 0건)의 '보유장비 등록' 버튼이 그 고객의 수정 화면으로 가야 한다.
// 과거 상대경로("./edit")라 /admin/customers/edit로 풀려 "고객 목록을 불러오지 못했습니다" 오류가 났다.
const SB = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const CO = `E2E보유장비버튼-${Date.now()}`;

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

test.describe("고객 상세 — 보유장비 등록 버튼", () => {
  let companyId = "";

  test.beforeAll(async () => {
    const r = await rest("companies", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([{ name: CO }]) });
    if (!r.ok) throw new Error(`companies 시드 실패: ${r.status} ${await r.text()}`);
    companyId = ((await r.json()) as { id: string }[])[0].id;
  });

  test.afterAll(async () => {
    if (companyId) await rest(`companies?id=eq.${companyId}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  });

  test("장비 0건 고객에서 '보유장비 등록' → 그 고객의 수정 화면", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("이메일").fill(ADMIN_EMAIL);
    await page.getByLabel("비밀번호").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "로그인" }).click();
    await page.waitForURL(/\/admin\//, { timeout: 20_000 });

    await page.goto(`/admin/customers/${companyId}?tab=equipment`);
    await page.getByRole("link", { name: "보유장비 등록" }).click();
    await page.waitForURL(new RegExp(`/admin/customers/${companyId}/edit`));
    await expect(page.getByText("고객 목록을 불러오지 못했습니다")).toHaveCount(0);
    await expect(page.getByText("고객 수정").first()).toBeVisible();
  });
});
