import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";

// 장비 이전 일정(2026-11-19 미팅):
//  대시보드 [+ 이전 등록] → 직접 입력(반출일·반입일 따로, 반출/반입 주소, 전기 직접 추가) → 등록
//  → 대시보드 캘린더에 반출·이전 중·반입 칩 → 칩 클릭 상세 → 이전 취소 → 캘린더에서 사라짐.
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@jhtech.local";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "jhtech-admin-dev";
const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const CO = "E2E이전고객상사";

const pg = new Client({ connectionString: DB_URL });

// KST 오늘 + n일 → YYYY-MM-DD
function kstDate(addDays: number): string {
  const t = new Date(Date.now() + 9 * 3600_000 + addDays * 86_400_000);
  return t.toISOString().slice(0, 10);
}

async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("이메일").fill(ADMIN_EMAIL);
  await page.getByLabel("비밀번호", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "로그인" }).click();
  await page.waitForURL(/\/admin\//, { timeout: 20_000 });
}

test.beforeAll(async () => {
  await pg.connect();
  await pg.query("delete from public.relocations where company=$1", [CO]);
});
test.afterAll(async () => {
  await pg.query("delete from public.relocations where company=$1", [CO]);
  await pg.end();
});

test("대시보드 [이전 등록] → 등록 → 캘린더 반출~반입 표시 → 취소하면 사라짐", async ({ page }) => {
  const outDate = kstDate(0);
  const inDate = kstDate(2);
  await login(page);
  await page.goto("/admin/dashboard");
  await page.getByTestId("relocation-new-link").click();
  await page.waitForURL(/\/admin\/relocations\/new$/);

  await page.getByLabel("회사명").fill(CO);
  await page.getByLabel("장비", { exact: true }).fill("R3");
  await page.getByLabel("반출일").fill(outDate);
  await page.getByLabel("반입일").fill(inDate);
  await page.getByLabel("반출 주소(기존 설치 장소)").fill("서울 구 공장");
  await page.getByLabel("반입 주소(새 설치 장소)").fill("경기 새 공장");
  await page.getByLabel("전기 관련 사전준비 직접 추가").fill("발전기 대여");
  await page.getByLabel("전기 관련 사전준비 직접 추가").press("Enter");
  await page.getByTestId("relocation-save").click();

  await page.waitForURL(/\/admin\/relocations\/[0-9a-f-]{36}\?saved=1$/, { timeout: 20_000 });
  await expect(page.getByTestId("relocation-saved")).toBeVisible();
  await expect(page.getByTestId("relocation-status")).toHaveText("예정");
  await expect(page.getByLabel("반입 주소(새 설치 장소)")).toHaveValue("경기 새 공장");
  await expect(page.getByRole("button", { name: "발전기 대여" })).toBeVisible();

  // 캘린더 — 3일짜리라 반출·이전 중·반입 칩
  await page.goto("/admin/dashboard");
  await expect(page.getByRole("link", { name: `${CO} 반출` })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: `${CO} 이전 중` })).toBeVisible();
  await expect(page.getByRole("link", { name: `${CO} 반입` })).toBeVisible();

  // 칩 클릭 → 상세 → 이전 취소
  await page.getByRole("link", { name: `${CO} 반입` }).click();
  await page.waitForURL(/\/admin\/relocations\/[0-9a-f-]{36}$/);
  page.once("dialog", (d) => void d.accept()); // 취소 확인 창
  await page.getByRole("button", { name: "이전 취소" }).click();
  await expect(page.getByTestId("relocation-status")).toHaveText("취소", { timeout: 15_000 });

  await page.goto("/admin/dashboard");
  await expect(page.getByText("처리 대기")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: `${CO} 반출` })).toHaveCount(0);
});
