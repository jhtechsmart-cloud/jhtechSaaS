import { test, expect, type Page } from "@playwright/test";

// 관리자 상단 통합 검색 E2E — 상단바 입력 → Enter → /admin/search 결과(묶음별) → 상세 이동.
// 자체 시드(REST service_role + 고유 이름) — 클린 게이트에서 skip 없이 돈다.
const SB = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";

const CO = "E2E통합검색상사";
const BIZ = "8231234567";

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
}

async function cleanup() {
  await rest(`applications?company=eq.${encodeURIComponent(CO)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
  await rest(`companies?name=eq.${encodeURIComponent(CO)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
}

async function seed(table: string, body: Record<string, unknown>): Promise<string> {
  const r = await rest(table, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([body]) });
  if (!r.ok) throw new Error(`${table} 시드 실패: ${r.status} ${await r.text()}`);
  return ((await r.json()) as { id: string }[])[0].id;
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(ADMIN_EMAIL);
  await page.getByLabel("비밀번호").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
}

test.describe.serial("관리자 통합 검색", () => {
  let companyId: string;
  let appId: string;

  test.beforeAll(async () => {
    await cleanup();
    companyId = await seed("companies", { name: CO, biz_no: BIZ, ceo: "김검색" });
    appId = await seed("applications", { company: CO, biz_no: BIZ, ceo: "김검색", status: "new", source: "public", fields: {} });
  });

  test.afterAll(async () => {
    // 이번 실행이 만든 행만 id로 삭제(이름 일괄 삭제는 시작 전 잔여물 정리에만 사용)
    const del = { method: "DELETE", headers: { Prefer: "return=minimal" } };
    if (appId) await rest(`applications?id=eq.${appId}`, del);
    if (companyId) await rest(`companies?id=eq.${companyId}`, del);
  });

  test("상단바에서 업체명 검색 → 고객·견적 의뢰 묶음에 표시 → 고객 상세로 이동", async ({ page }) => {
    await login(page);
    const box = page.getByRole("searchbox", { name: "통합 검색" });
    await box.fill(CO);
    await box.press("Enter");
    await page.waitForURL(/\/admin\/search\?q=/);

    await expect(page.getByRole("heading", { name: "통합 검색" })).toBeVisible();
    await expect(box).toHaveValue(CO); // 결과 화면에서도 검색어 유지
    await expect(page.getByTestId("search-group-customers")).toContainText(CO);
    const apps = page.getByTestId("search-group-applications");
    await expect(apps).toContainText(CO);
    await expect(apps.locator(`a[href="/admin/applications/${appId}"]`)).toBeVisible();
    await expect(page.getByTestId("search-group-service_requests")).toContainText("결과 없음");

    await page.getByTestId("search-group-customers").getByRole("link", { name: new RegExp(CO) }).click();
    await page.waitForURL(new RegExp(`/admin/customers/${companyId}`));
  });

  test("하이픈 넣은 사업자번호로도 찾는다", async ({ page }) => {
    await login(page);
    await page.goto(`/admin/search?q=${encodeURIComponent("823-12-34567")}`);
    await expect(page.getByTestId("search-group-applications")).toContainText(CO);
  });

  test("특수문자만 넣으면 안내 문구만 보이고 오류 없음", async ({ page }) => {
    await login(page);
    await page.goto(`/admin/search?q=${encodeURIComponent(",()%")}`);
    await expect(page.getByText("업체명, 접수번호(REQ-·SR-), 사업자번호, 장비명으로 찾을 수 있습니다.")).toBeVisible();
    await expect(page.getByTestId("search-group-customers")).toHaveCount(0);
  });
});
