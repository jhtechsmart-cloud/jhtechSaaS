import { test, expect } from "@playwright/test";

// 계약완료 전환 → 마지막 발행 견적의 장비가 고객 보유장비로 자동 등록되고 토스트로 안내된다.
const SB = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const RUN = Date.now();
const CO = `E2E계약장비상사-${RUN}`;
const EQ = `E2E계약장비-${RUN}`;
const HDR = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...HDR, ...(init.headers ?? {}) } });
}

async function insert(table: string, body: Record<string, unknown>): Promise<string> {
  const r = await rest(table, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify([body]) });
  if (!r.ok) throw new Error(`${table} 시드 실패: ${r.status} ${await r.text()}`);
  return ((await r.json()) as { id: string }[])[0].id;
}

test.describe("계약완료 시 보유장비 자동 등록", () => {
  let equipmentId = "";
  let companyId = "";
  let appId = "";

  test.beforeAll(async () => {
    const users = await fetch(`${SB}/auth/v1/admin/users?per_page=200`, { headers: HDR });
    const admin = ((await users.json()) as { users: { id: string; email: string }[] }).users.find((u) => u.email === ADMIN_EMAIL);
    if (!admin) throw new Error("관리자 계정 시드 없음 — seed-local.sh 먼저");
    equipmentId = await insert("equipment", { name: EQ, base_price: 1, status: "active" });
    companyId = await insert("companies", { name: CO });
    appId = await insert("applications", { company: CO, company_id: companyId, assignee_id: admin.id, status: "quote_sent", source: "manual", fields: {} });
    await insert("quotes", {
      application_id: appId,
      status: "issued",
      assignee_id: admin.id,
      delivery_date: "2026-12-24",
      items: [
        { name: EQ, unitPrice: 1, quantity: 2, equipmentId },
        { name: "직접입력 품목", unitPrice: 1, quantity: 1 },
      ],
      options: [],
    });
  });

  test.afterAll(async () => {
    const del = { method: "DELETE", headers: { Prefer: "return=minimal" } };
    if (appId) await rest(`applications?id=eq.${appId}`, del);
    if (companyId) await rest(`companies?id=eq.${companyId}`, del); // company_equipment는 CASCADE
    if (equipmentId) await rest(`equipment?id=eq.${equipmentId}`, del);
  });

  test("상태를 계약완료로 바꾸면 견적 장비 2대가 보유장비로 등록되고 안내된다", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("이메일").fill(ADMIN_EMAIL);
    await page.getByLabel("비밀번호").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "로그인" }).click();
    await page.waitForURL(/\/admin\//, { timeout: 20_000 });

    await page.goto(`/admin/applications/${appId}`);
    const statusSelect = page.locator("select").filter({ has: page.locator('option[value="delivered"]') });
    await statusSelect.selectOption("delivered");
    await page.getByRole("button", { name: "변경", exact: true }).click();
    await expect(page.getByTestId("app-status")).toHaveText("계약완료", { timeout: 15_000 });
    await expect(page.getByText("견적서의 장비 2대를 고객 보유장비로 자동 등록했습니다.")).toBeVisible();

    // DB 확인 — 직접입력 품목 제외, 구매일=납품일
    const r = await rest(`company_equipment?company_id=eq.${companyId}&select=equipment_id,purchased_at,source_application_id`);
    const rows = (await r.json()) as { equipment_id: string; purchased_at: string; source_application_id: string }[];
    expect(rows).toHaveLength(2);
    expect(rows.every((x) => x.equipment_id === equipmentId && x.purchased_at === "2026-12-24" && x.source_application_id === appId)).toBe(true);

    // 고객 상세 보유장비 탭에 표시
    await page.goto(`/admin/customers/${companyId}?tab=equipment`);
    await expect(page.getByText(EQ).first()).toBeVisible();
  });
});
