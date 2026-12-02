import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";

// #12 조회 전용 계정(applications.view_all만)의 견적서 PDF 열람.
//  수정 전: PDF 라우트가 quotes.write를 요구해 403("권한이 없습니다").
//  수정 후: 권한 통과 → 없는 견적은 404("견적서 PDF가 아직 없습니다"). 권한 없는 계정은 계속 403.
// (PDF 파일 읽기 자체는 스토리지 정책 — db-tests storage.test.ts가 검증)
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "e2eViewOnly1234";
const VIEWER_EMAIL = "e2e-quote-viewer@jhtech.test";
const NOPERM_EMAIL = "e2e-quote-noperm@jhtech.test";
const MISSING_QUOTE = "00000000-0000-4000-8000-0000000000c1";

const pg = new Client({ connectionString: DB_URL });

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
  await pg.query(`update public.profiles set permissions=$2::text[], must_change_password=false where id=$1`, [id, permissions]);
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin(\/|$)/, { timeout: 20_000 });
}

test.beforeAll(async () => {
  await pg.connect();
  await createUser(VIEWER_EMAIL, "{applications.view_all}");
  // 콘솔엔 들어갈 수 있지만 견적 조회 권한은 없는 계정
  await createUser(NOPERM_EMAIL, "{customers.view_all}");
});
test.afterAll(async () => {
  await deleteUser(VIEWER_EMAIL);
  await deleteUser(NOPERM_EMAIL);
  await pg.end();
});

test("조회 전용 계정은 견적서 PDF 라우트 권한을 통과한다", async ({ page }) => {
  await login(page, VIEWER_EMAIL);
  const res = await page.request.get(`/admin/quotes/${MISSING_QUOTE}/pdf`, { maxRedirects: 0 });
  expect(res.status()).toBe(404);
  expect(await res.text()).toContain("견적서 PDF가 아직 없습니다");
});

test("견적 조회 권한이 없는 계정은 계속 403", async ({ page }) => {
  await login(page, NOPERM_EMAIL);
  const res = await page.request.get(`/admin/quotes/${MISSING_QUOTE}/pdf`, { maxRedirects: 0 });
  expect(res.status()).toBe(403);
});
