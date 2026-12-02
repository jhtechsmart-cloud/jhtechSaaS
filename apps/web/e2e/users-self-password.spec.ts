import { test, expect } from "@playwright/test";

// 본인 계정 임시 비밀번호 재설정 금지 (#198):
//  관리자가 사용자 관리에서 '본인' 편집 화면을 열면 재설정 버튼 대신 '계정 설정에서 변경' 안내.
//  (admin API 재설정은 본인 세션을 무효화해 임시 비번을 보기 전에 잠기기 때문)
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const SALES_EMAIL = process.env.E2E_SALES_EMAIL ?? "sales@jhtech.local";

async function userIdByEmail(email: string): Promise<string> {
  const res = await fetch(`${LOCAL_SUPABASE_URL}/auth/v1/admin/users?per_page=1000`, {
    headers: { apikey: LOCAL_SERVICE_ROLE_KEY, Authorization: `Bearer ${LOCAL_SERVICE_ROLE_KEY}` },
  });
  const body = (await res.json()) as { users?: { id: string; email?: string }[] };
  const u = (body.users ?? []).find((x) => x.email === email);
  if (!u) throw new Error(`시드 계정 없음: ${email}`);
  return u.id;
}

test("본인 편집 화면은 임시 비밀번호 재설정 대신 계정 설정 안내", async ({ page }) => {
  const adminId = await userIdByEmail(ADMIN_EMAIL);
  const salesId = await userIdByEmail(SALES_EMAIL);

  await page.goto("/login");
  await page.getByLabel("이메일").fill(ADMIN_EMAIL);
  await page.getByLabel("비밀번호", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });

  // 본인: 재설정 버튼 없음 + 계정 설정 안내 → /admin/account
  await page.goto(`/admin/users/${adminId}`);
  await expect(page.getByRole("button", { name: "계정 설정에서 변경" })).toBeVisible();
  await expect(page.getByRole("button", { name: "임시 비밀번호로 재설정" })).toHaveCount(0);
  await page.getByRole("button", { name: "계정 설정에서 변경" }).click();
  await page.waitForURL(/\/admin\/account/);

  // 다른 계정: 재설정 버튼 그대로(클릭은 안 함 — 시드 계정 비번이 바뀌면 다른 e2e가 깨짐)
  await page.goto(`/admin/users/${salesId}`);
  await expect(page.getByRole("button", { name: "임시 비밀번호로 재설정" })).toBeVisible();
});
