import { test, expect, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

// 고객 담당영업 드롭다운 부서별 묶음 + '미배정' 저장 — 새 등록·수정·목록 필터.
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PASSWORD = "e2eAssignee1234";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const CO = "E2E담당묶음상사";
const STAFF = [
  { email: "e2e-asg-sales@jhtech.test", name: "E2E묶음영업", position: "과장", department: "sales" },
  { email: "e2e-asg-tech@jhtech.test", name: "E2E묶음기술", position: null, department: "tech" },
  { email: "e2e-asg-none@jhtech.test", name: "E2E묶음미지정", position: null, department: null },
];

const pg = new Client({ connectionString: DB_URL });
const ids: string[] = [];

function svc(path: string, init: RequestInit = {}) {
  return fetch(`${LOCAL_SUPABASE_URL}${path}`, {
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
  await pg.query("delete from public.companies where name=$1", [CO]);
  const rows = (await pg.query("select id from auth.users where email = any($1)", [STAFF.map((s) => s.email)])).rows;
  for (const r of rows) await svc(`/auth/v1/admin/users/${r.id}`, { method: "DELETE" });
}

test.beforeAll(async () => {
  await pg.connect();
  await cleanup();
  for (const s of STAFF) {
    const res = await svc("/auth/v1/admin/users", {
      method: "POST",
      body: JSON.stringify({ email: s.email, password: PASSWORD, email_confirm: true }),
    });
    if (!res.ok) throw new Error(`계정 생성 실패: ${await res.text()}`);
    const id = ((await res.json()) as { id: string }).id;
    ids.push(id);
    await pg.query("update public.profiles set name=$2, position=$3, department=$4, is_active=true, must_change_password=false where id=$1", [
      id, s.name, s.position, s.department,
    ]);
  }
});

test.afterAll(async () => {
  await cleanup();
  await pg.end();
});

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(ADMIN_EMAIL);
  await page.getByLabel("비밀번호", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
}

// 세 직원이 각자 부서 묶음 안에 있고, 부서 순서가 지켜지는지.
async function expectGrouped(select: Locator) {
  await expect(select.locator('optgroup[label="영업부"] > option', { hasText: "E2E묶음영업 과장" })).toHaveCount(1);
  await expect(select.locator('optgroup[label="기술부"] > option', { hasText: "E2E묶음기술" })).toHaveCount(1);
  await expect(select.locator('optgroup[label="부서 미지정"] > option', { hasText: "E2E묶음미지정" })).toHaveCount(1);
  const labels = await select.locator("optgroup").evaluateAll((els) => els.map((e) => (e as HTMLOptGroupElement).label));
  expect(labels[0]).toBe("영업부");
  expect(labels[labels.length - 1]).toBe("부서 미지정");
}

async function savedAssignee() {
  return (await pg.query("select assignee_id from public.companies where name=$1", [CO])).rows[0]?.assignee_id;
}

test("새 등록 '미배정' → 실제 미배정 저장, 수정에서 담당자 지정 → 저장, 목록 필터도 부서별", async ({ page }) => {
  await login(page);
  await page.goto("/admin/customers/new?mode=direct");
  await expect(page.getByLabel("업체명 *")).toBeEnabled({ timeout: 15_000 });
  const select = page.locator('select[name="assignee_id"]');
  await expectGrouped(select);

  await page.getByLabel("업체명 *").fill(CO);
  await page.getByLabel("사업자번호 없음").check();
  await page.getByLabel("대표자").fill("김대표");
  await page.getByRole("textbox", { name: "본사주소" }).fill("서울시 강남구 테스트로 1");
  await page.getByLabel("휴대폰").fill("010-7777-2222");
  await page.getByRole("button", { name: "저장" }).click();
  await page.waitForURL(/\/admin\/customers\/[0-9a-f-]+\/edit/, { timeout: 20_000 });
  expect(await savedAssignee()).toBeNull();

  await expect(select).toHaveValue("");
  await expectGrouped(select);
  await select.selectOption({ label: "E2E묶음영업 과장" });
  await page.getByRole("button", { name: "저장" }).click();
  await expect.poll(savedAssignee, { timeout: 15_000 }).toBe(ids[0]);

  await page.goto("/admin/customers");
  const filter = page.getByLabel("담당영업 필터");
  await expectGrouped(filter);
  await filter.selectOption({ label: "E2E묶음영업 과장" });
  await expect(page.getByRole("link", { name: CO }).first()).toBeVisible({ timeout: 15_000 });
});
