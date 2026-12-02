import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "pg";
import { asAnon, asPostgres, asUser, inRollbackTx, makeClient, seedAuthUser, UID } from "./helpers";

// 장비 이전 일정(2026-11-19 미팅) — 조회는 직원 전원, 등록·수정은 release_orders.write, 삭제는 users.manage.
let c: Client;
beforeAll(async () => {
  c = await makeClient();
});
afterAll(async () => {
  await c.end();
});

// sales1=release_orders.write, sales2=권한 없음(조회만), admin=users.manage.
async function seed(): Promise<void> {
  await asPostgres(c);
  await seedAuthUser(c, UID.sales1, "s1@jhtech.test");
  await seedAuthUser(c, UID.sales2, "s2@jhtech.test");
  await seedAuthUser(c, UID.admin, "admin@jhtech.test");
  await c.query("update public.profiles set permissions='{release_orders.write}' where id=$1", [UID.sales1]);
  await c.query("update public.profiles set permissions='{users.manage}' where id=$1", [UID.admin]);
}

const INSERT =
  "insert into public.relocations (company, out_date, in_date, out_address, in_address) values ($1,$2,$3,'구 주소','새 주소') returning id, created_by";

describe("relocations — RLS·제약", () => {
  test("release_orders.write 보유자는 등록 가능, created_by는 서버가 본인으로 강제", async () => {
    await inRollbackTx(c, async () => {
      await seed();
      await asUser(c, UID.sales1);
      const r = await c.query(INSERT, ["이전고객", "2026-12-10", "2026-12-12"]);
      expect(r.rows[0].created_by).toBe(UID.sales1);
    });
  });

  test("권한 없는 직원은 등록 불가(조회는 가능)", async () => {
    await inRollbackTx(c, async () => {
      await seed();
      await asUser(c, UID.sales1);
      await c.query(INSERT, ["이전고객", "2026-12-10", "2026-12-10"]);
      await asUser(c, UID.sales2);
      expect((await c.query("select id from public.relocations")).rowCount).toBe(1);
      await c.query("savepoint s");
      await expect(c.query(INSERT, ["무권한", "2026-12-10", "2026-12-10"])).rejects.toThrow(/row-level security/);
      await c.query("rollback to savepoint s");
    });
  });

  test("권한 없는 직원은 수정해도 0행, anon은 조회 0행", async () => {
    await inRollbackTx(c, async () => {
      await seed();
      await asUser(c, UID.sales1);
      await c.query(INSERT, ["이전고객", "2026-12-10", "2026-12-10"]);
      await asUser(c, UID.sales2);
      expect((await c.query("update public.relocations set memo='x'")).rowCount).toBe(0);
      await asAnon(c);
      expect((await c.query("select id from public.relocations")).rowCount).toBe(0);
    });
  });

  test("반입일이 반출일보다 빠르면 거부", async () => {
    await inRollbackTx(c, async () => {
      await seed();
      await asUser(c, UID.sales1);
      await c.query("savepoint s");
      await expect(c.query(INSERT, ["이전고객", "2026-12-10", "2026-12-09"])).rejects.toThrow(/relocations_dates/);
      await c.query("rollback to savepoint s");
    });
  });

  test("삭제는 users.manage만 — 작성자도 삭제 0행", async () => {
    await inRollbackTx(c, async () => {
      await seed();
      await asUser(c, UID.sales1);
      await c.query(INSERT, ["이전고객", "2026-12-10", "2026-12-10"]);
      expect((await c.query("delete from public.relocations")).rowCount).toBe(0);
      await asUser(c, UID.admin);
      expect((await c.query("delete from public.relocations")).rowCount).toBe(1);
    });
  });
});
