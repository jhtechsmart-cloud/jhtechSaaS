import { test, expect, type Page } from "@playwright/test";

// 상품공급계약서 작성 E2E.
// REST(service_role)로 고객 미연결 의뢰(admin 배정) + 발행 견적 시드 → admin 로그인 → 의뢰 상세 →
// '상품공급계약서' 진입 → 자동채움·대금 경고·임시저장·발행 잠금·수정(새 버전) V2 확인,
// 별도 영업 계정(해당 의뢰 담당 아님·view_all 없음)은 계약서 URL 접근 시 '찾을 수 없음'.
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";

const APP_BIZ = "8012345688";
const APP_CO = "E2E_계약서사";
const SALES_EMAIL = "sales@jhtech.local";
const SALES_PASSWORD = "jhtech-sales-dev";
// 견적 장비줄 id — 카탈로그에 없어도 줄 자체는 품목으로 채워진다(분류명만 빈 값).
const FAKE_EQUIPMENT_ID = "11111111-1111-4111-8111-111111111111";

function rest(path: string, init: RequestInit = {}) {
  return fetch(`${LOCAL_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: LOCAL_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${LOCAL_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function cleanup() {
  // applications 삭제 시 quotes·supply_contracts는 ON DELETE CASCADE로 함께 제거.
  await rest(`applications?biz_no=eq.${APP_BIZ}`, { method: "DELETE", headers: { Prefer: "return=minimal" } }).catch(() => {});
}

let appId: string;

async function login(page: Page, email = ADMIN_EMAIL, password = ADMIN_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호").fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
}

test.describe.serial("상품공급계약서 작성 E2E", () => {
  test.beforeAll(async () => {
    await cleanup();
    // 고객 미연결(company_id null) 의뢰 — 갑 정보는 의뢰 신청 정보로 채워져야 한다.
    // 담당자 = admin. (미배정이면 영업의 applications.claim으로 의뢰가 읽혀 step 7이 성립하지 않는다.)
    // profiles에는 email이 없어 auth admin API로 admin 계정 id를 찾는다(profiles.id = auth.users.id).
    const usersRes = await fetch(`${LOCAL_SUPABASE_URL}/auth/v1/admin/users?per_page=200`, {
      headers: { apikey: LOCAL_SERVICE_ROLE_KEY, Authorization: `Bearer ${LOCAL_SERVICE_ROLE_KEY}` },
    });
    const adminId = ((await usersRes.json()) as { users: Array<{ id: string; email: string }> }).users.find(
      (u) => u.email === ADMIN_EMAIL,
    )?.id;
    if (!adminId) throw new Error("admin 계정 조회 실패");
    const appRes = await rest("applications", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([
        { company: APP_CO, biz_no: APP_BIZ, phone: "010-1234-5678", address: "서울시 강남구 1", status: "quoted", fields: {}, assignee_id: adminId },
      ]),
    });
    if (!appRes.ok) throw new Error(`application 시드 실패: ${appRes.status} ${await appRes.text()}`);
    appId = ((await appRes.json()) as Array<{ id: string }>)[0].id;

    // 발행 견적 — 장비 1·포함옵션 2·추가옵션 1, 공급가 25,000,000 / 부가세 2,500,000.
    const qRes = await rest("quotes", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify([
        {
          application_id: appId,
          quote_no: "PENDING",
          version: 1,
          items: [{ name: "UV3300S", unitPrice: 25000000, quantity: 1, equipmentId: FAKE_EQUIPMENT_ID }],
          options: [
            { name: "포함옵션A", unitPrice: 0, quantity: 1, kind: "included" },
            { name: "포함옵션B", unitPrice: 0, quantity: 1, kind: "included" },
            { name: "추가옵션C", unitPrice: 0, quantity: 1, kind: "extra" },
          ],
          supply_price: 25000000,
          tax_price: 2500000,
          total: 27500000,
          status: "issued",
          delivery_date: "2027-01-15",
        },
      ]),
    });
    if (!qRes.ok) throw new Error(`quote 시드 실패: ${qRes.status} ${await qRes.text()}`);
  });

  test.afterAll(async () => {
    await cleanup();
  });

  test("진입·자동채움 → 대금 경고 → 임시저장 → 발행·잠금 → 수정(새 버전) V2", async ({ page }) => {
    await login(page);

    // 1) 의뢰 상세 → 계약서 진입
    await page.goto(`/admin/applications/${appId}`);
    await page.getByTestId("contract-link").click();
    await page.waitForURL(/\/contract$/, { timeout: 20_000 });

    // 2) 자동채움 — 고객 미연결이라 의뢰 신청 정보
    await expect(page.getByLabel("상호")).toHaveValue(APP_CO);
    await expect(page.getByLabel("공급가", { exact: true })).toHaveValue("25,000,000");
    await expect(page.getByTestId("contract-total")).toHaveText("27,500,000");
    await expect(page.getByTestId("contract-total-korean")).toContainText("이천칠백오십만");
    await expect(page.getByLabel("납품예정일")).toHaveValue("2027-01-15");
    await expect(page.getByLabel(/^품목 1 상세 \d$/)).toHaveCount(3);

    // 3) 대금 — 계약금·잔금은 공급가 기준, V.A.T 행은 합계의 10%로 자동. 계약금만이면 경고, 잔금까지 채워 총액과 같아지면 사라짐
    await page.getByLabel("계약금 금액").fill("10000000");
    await expect(page.getByLabel("V.A.T 금액")).toHaveValue("1,000,000");
    await expect(page.getByText("대금 합계가 총액과 다릅니다")).toBeVisible();
    await page.getByLabel("잔금 금액").fill("15000000");
    await expect(page.getByLabel("V.A.T 금액")).toHaveValue("2,500,000");
    await expect(page.getByText("대금 합계가 총액과 다릅니다")).toHaveCount(0);

    // 4) 특기사항 → 임시저장 → 새로고침 후 유지
    await page.getByRole("button", { name: "특기사항 추가" }).click();
    await page.getByLabel("특기사항 1", { exact: true }).fill("설치비 별도");
    await page.getByTestId("contract-save").click();
    await expect(page.getByTestId("contract-feedback")).toContainText("임시저장", { timeout: 15_000 });
    await page.reload();
    await expect(page.getByLabel("특기사항 1", { exact: true })).toHaveValue("설치비 별도");
    await expect(page.getByLabel("계약금 금액")).toHaveValue("10,000,000");

    // 5) 발행 → 잠금 표시 + [수정(새 버전)] (워커 미가동이라 PDF는 생성 중 상태)
    await page.getByTestId("contract-issue").click();
    await expect(page.getByTestId("contract-issued-banner")).toContainText("발행됨", { timeout: 20_000 });
    await expect(page.getByTestId("contract-edit")).toBeVisible();
    await expect(page.getByTestId("contract-pdf-pending").first()).toBeVisible();
    await expect(page.getByLabel("상호")).toBeDisabled();
    await expect(page.getByTestId("contract-issue")).toHaveCount(0);

    // 6) 수정(새 버전) → 특기사항 복사돼 있음 → 저장 → 버전 목록 V2
    await page.getByTestId("contract-edit").click();
    await expect(page.getByLabel("특기사항 1", { exact: true })).toHaveValue("설치비 별도");
    await expect(page.getByLabel("상호")).toBeEnabled();
    await page.getByTestId("contract-save").click();
    await expect(page.getByTestId("contract-versions")).toContainText("V2", { timeout: 20_000 });
    await expect(page.getByTestId("contract-versions")).toContainText("V1");
  });

  test("타 담당 영업은 계약서 URL 직접 접근 시 찾을 수 없음", async ({ page }) => {
    // admin 담당 의뢰 → 영업(quotes.write, view_all 없음, 담당 아님)은 계약서 스코프 밖.
    await login(page, SALES_EMAIL, SALES_PASSWORD);
    await page.goto(`/admin/applications/${appId}/contract`);
    await expect(page.getByText("찾을 수 없")).toBeVisible({ timeout: 20_000 });
  });
});
