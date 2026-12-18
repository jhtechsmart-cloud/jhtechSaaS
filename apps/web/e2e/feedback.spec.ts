import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

// 수정요청 — 영업이 사진과 함께 요청 → 담당자(feedback.manage)가 미처리 배지로 보고 답변 → 영업이 답변 확인.
// 관리자(users.manage) 단독은 담당자가 아니므로, 테스트 동안만 관리자 계정에 feedback.manage를 붙인다.
const SB = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const HDR = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const SALES_EMAIL = process.env.E2E_SALES_EMAIL ?? "sales@jhtech.local";
const SALES_PASSWORD = process.env.E2E_SALES_PASSWORD ?? "jhtech-sales-dev";
const TITLE = `E2E 수정요청 ${Date.now()}`;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(email);
  await page.getByLabel("비밀번호", { exact: true }).fill(password);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
}

async function profileByEmail(email: string): Promise<{ id: string; permissions: string[] }> {
  const users = await fetch(`${SB}/auth/v1/admin/users?per_page=200`, { headers: HDR });
  const u = ((await users.json()) as { users: { id: string; email: string }[] }).users.find((x) => x.email === email);
  if (!u) throw new Error(`${email} 시드 없음 — seed-local.sh 먼저`);
  const r = await fetch(`${SB}/rest/v1/profiles?id=eq.${u.id}&select=id,permissions`, { headers: HDR });
  return ((await r.json()) as { id: string; permissions: string[] }[])[0]!;
}

async function setPermissions(id: string, permissions: string[]) {
  const r = await fetch(`${SB}/rest/v1/profiles?id=eq.${id}`, {
    method: "PATCH",
    headers: { ...HDR, Prefer: "return=minimal" },
    body: JSON.stringify({ permissions }),
  });
  if (!r.ok) throw new Error(`권한 변경 실패 ${r.status}`);
}

test.describe.serial("수정요청", () => {
  let admin: { id: string; permissions: string[] };

  test.beforeAll(async () => {
    admin = await profileByEmail(ADMIN_EMAIL);
    await setPermissions(admin.id, [...new Set([...admin.permissions, "feedback.manage"])]);
  });

  test.afterAll(async () => {
    await setPermissions(admin.id, admin.permissions.filter((p) => p !== "feedback.manage"));
    await fetch(`${SB}/rest/v1/jobs?type=eq.feedback_notice`, { method: "DELETE", headers: HDR });
    await fetch(`${SB}/rest/v1/feedback_requests?title=eq.${encodeURIComponent(TITLE)}`, { method: "DELETE", headers: HDR });
  });

  test("영업이 사진과 함께 수정요청을 올린다", async ({ page }) => {
    await login(page, SALES_EMAIL, SALES_PASSWORD);
    await page.getByRole("link", { name: "수정요청" }).first().click();
    await expect(page).toHaveURL(/\/admin\/feedback$/);
    await page.getByRole("link", { name: "+ 수정요청 작성" }).click();
    await page.getByLabel("제목").fill(TITLE);
    await page.getByLabel("내용").fill("견적 저장을 누르면 멈춥니다");
    await page.getByTestId("feedback-photo-input").setInputFiles(path.join(__dirname, "fixtures", "sample.png"));
    await expect(page.getByText("올리는 중…")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText("실패", { exact: true })).toHaveCount(0);
    await expect(page.getByAltText("첨부 미리보기")).toHaveCount(1);
    await page.getByRole("button", { name: "수정요청 등록" }).click();

    await expect(page.getByText("수정요청을 등록했습니다.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
    await expect(page.getByAltText("첨부 사진 1")).toBeVisible();
    await expect(page.getByTestId("feedback-status")).toHaveText("접수");
    // 영업에겐 답변 폼이 없다
    await expect(page.getByRole("button", { name: "답변 저장" })).toHaveCount(0);
  });

  test("담당자가 목록에서 보고 답변한다 → 영업이 답변을 본다", async ({ page, browser }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.goto("/admin/feedback");
    await expect(page.getByText(/미처리 \d+건/)).toBeVisible();
    await page.getByRole("link", { name: new RegExp(TITLE) }).click();
    await page.getByLabel("처리 상태").selectOption("done");
    await page.getByLabel("답변").fill("수정했습니다. 다시 확인해 주세요.");
    await page.getByRole("button", { name: "답변 저장" }).click();
    await expect(page.getByText("작성자에게 답변 알림 메일이 발송됩니다.")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("feedback-status")).toHaveText("처리 완료");

    // 알림 잡 2건(새 요청·답변)이 쌓였다
    const jobs = await fetch(`${SB}/rest/v1/jobs?type=eq.feedback_notice&select=payload`, { headers: HDR });
    const kinds = ((await jobs.json()) as { payload: { kind: string } }[]).map((j) => j.payload.kind);
    expect(kinds).toEqual(expect.arrayContaining(["new", "reply"]));

    const ctx = await browser.newContext();
    const sales = await ctx.newPage();
    await login(sales, SALES_EMAIL, SALES_PASSWORD);
    await sales.goto("/admin/feedback");
    await sales.getByRole("link", { name: new RegExp(TITLE) }).click();
    await expect(sales.getByTestId("feedback-reply")).toContainText("수정했습니다. 다시 확인해 주세요.");
    await ctx.close();
  });
});
