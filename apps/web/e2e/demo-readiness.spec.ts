import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";

// 납품 시연 전 점검에서 찾은 화면 버그 회귀 테스트(2026-12-02):
//  - 고객 '전체조회'만 있는 계정: '고객' 메뉴는 보이는데 목록·상세가 '접근 권한 없음'이던 문제 → 읽기 전용 열람
//  - 고객 [삭제]: 삭제 권한 없는 수정 권한자에게도 보이던 버튼 → 숨김
//  - 관리 화면 링크로 들어와 로그인하면 대시보드로 튕기던 문제 → 원래 화면 복귀
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "e2eReadiness1234";
const VIEWER = "e2e-cust-viewer@jhtech.test";
const EDITOR = "e2e-cust-editor@jhtech.test";
const CO = "E2E시연점검상사";

const pg = new Client({ connectionString: DB_URL });
let companyId = "";

function svc(path: string, init: RequestInit = {}) {
  return fetch(`${LOCAL_SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: LOCAL_SERVICE_ROLE_KEY, Authorization: `Bearer ${LOCAL_SERVICE_ROLE_KEY}`, ...(init.headers ?? {}) },
  });
}
async function deleteUser(email: string) {
  const res = await svc("/auth/v1/admin/users?per_page=1000").catch(() => null);
  if (!res || !res.ok) return;
  const body = (await res.json()) as { users?: { id: string; email?: string }[] };
  const u = (body.users ?? []).find((x) => x.email === email);
  if (u) await svc(`/auth/v1/admin/users/${u.id}`, { method: "DELETE" }).catch(() => {});
}
async function createUser(email: string, permissions: string) {
  await deleteUser(email);
  const created = await svc("/auth/v1/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }),
  });
  if (!created.ok) throw new Error(`계정 생성 실패: ${await created.text()}`);
  const id = ((await created.json()) as { id: string }).id;
  await pg.query("update public.profiles set permissions=$2::text[], must_change_password=false where id=$1", [id, permissions]);
}
async function login(page: Page, email: string) {
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
}

test.beforeAll(async () => {
  await pg.connect();
  await pg.query("delete from public.companies where name=$1", [CO]);
  const biz = String(9200000000 + Math.floor(Math.random() * 1_000_000));
  companyId = (await pg.query("insert into public.companies (name, biz_no) values ($1,$2) returning id", [CO, biz])).rows[0].id;
  await createUser(VIEWER, "{customers.view_all}");
  await createUser(EDITOR, "{customers.edit,customers.view_all}");
});
test.afterAll(async () => {
  await deleteUser(VIEWER);
  await deleteUser(EDITOR);
  await pg.query("delete from public.companies where name=$1", [CO]);
  await pg.end();
});

test("로그아웃 상태로 고객 상세 링크 → 로그인 → 그 고객 상세로 복귀 + 전체조회만이면 읽기 전용", async ({ page }) => {
  await page.goto(`/admin/customers/${companyId}`);
  await page.waitForURL(/\/login\?next=/);
  await login(page, VIEWER);
  await page.waitForURL(new RegExp(`/admin/customers/${companyId}$`), { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: CO })).toBeVisible();
  await expect(page.getByText("접근 권한이 없습니다")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "수정", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "견적 작성" })).toHaveCount(0);

  await page.goto("/admin/customers");
  await expect(page.getByRole("heading", { name: "고객 목록" })).toBeVisible();
  await expect(page.getByRole("link", { name: "+ 고객 등록" })).toHaveCount(0);
});

test("고객 수정 권한만(삭제 권한 없음)이면 수정 화면에 [삭제] 버튼이 없다", async ({ page }) => {
  await page.goto("/login");
  await login(page, EDITOR);
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
  await page.goto(`/admin/customers/${companyId}/edit`);
  await expect(page.getByRole("heading", { name: "고객 수정" })).toBeVisible();
  await expect(page.getByRole("button", { name: "삭제", exact: true })).toHaveCount(0);
});
