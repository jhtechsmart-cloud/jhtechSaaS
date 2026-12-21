import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "pg";
import { asPostgres, asService, asUser, inRollbackTx, makeClient, seedAuthUser, UID } from "./helpers";

// 상품공급계약서 — 채번·버전·행 스코프 RLS·발행본 동결·삭제·PDF 버킷 스코프.
let c: Client;
beforeAll(async () => {
  c = await makeClient();
});
afterAll(async () => {
  await c.end();
});

// sales1=배정자(quotes.write), sales2=타 담당(quotes.write), admin=users.manage. 배정 의뢰 1건.
async function seed(): Promise<string> {
  await asPostgres(c);
  await seedAuthUser(c, UID.sales1, "s1@jhtech.test");
  await seedAuthUser(c, UID.sales2, "s2@jhtech.test");
  await seedAuthUser(c, UID.admin, "admin@jhtech.test");
  await c.query("update public.profiles set permissions='{quotes.write}' where id in ($1,$2)", [UID.sales1, UID.sales2]);
  await c.query("update public.profiles set permissions='{users.manage}' where id=$1", [UID.admin]);
  const a = await c.query(
    "insert into public.applications (company, email, assignee_id) values ('애드넷','c@x.com',$1) returning id",
    [UID.sales1],
  );
  return a.rows[0].id as string;
}

const INS = "insert into public.supply_contracts (application_id, version) values ($1,$2) returning id, seq_no, status";

describe("supply_contracts — 채번·RLS", () => {
  test("배정 영업은 INSERT, seq_no CON-, 같은 의뢰 v2는 seq_no 동일", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asUser(c, UID.sales1);
      const v1 = await c.query(INS, [appId, 1]);
      const v2 = await c.query(INS, [appId, 2]);
      expect(v1.rows[0].seq_no).toMatch(/^CON-\d{8}-\d{5}$/);
      expect(v1.rows[0].status).toBe("draft");
      expect(v2.rows[0].seq_no).toBe(v1.rows[0].seq_no);
    });
  });

  test("타 담당 영업: SELECT 0행, INSERT 거부", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asService(c);
      await c.query(INS, [appId, 1]);
      await asUser(c, UID.sales2);
      const r = await c.query("select id from public.supply_contracts");
      expect(r.rowCount).toBe(0);
      await expect(c.query(INS, [appId, 2])).rejects.toThrow();
    });
  });

  test("quotes.write 없는 배정자 INSERT 거부", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asPostgres(c);
      await c.query("update public.profiles set permissions='{}' where id=$1", [UID.sales1]);
      await asUser(c, UID.sales1);
      await expect(c.query(INS, [appId, 1])).rejects.toThrow();
    });
  });

  test("view_all 보유자는 SELECT 가능", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asService(c);
      await c.query(INS, [appId, 1]);
      await asPostgres(c);
      await c.query("update public.profiles set permissions='{applications.view_all}' where id=$1", [UID.sales2]);
      await asUser(c, UID.sales2);
      const r = await c.query("select id from public.supply_contracts");
      expect(r.rowCount).toBe(1);
    });
  });
});

describe("supply_contracts — 발행본 동결", () => {
  async function issued(appId: string): Promise<string> {
    await asService(c);
    const r = await c.query(
      "insert into public.supply_contracts (application_id, details) values ($1,'{\"a\":1}') returning id",
      [appId],
    );
    await c.query("update public.supply_contracts set status='issued' where id=$1", [r.rows[0].id]);
    return r.rows[0].id as string;
  }

  test("issued: details UPDATE 예외, pdf_url UPDATE 성공", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      const id = await issued(appId);
      await expect(
        c.query("update public.supply_contracts set details='{\"a\":2}' where id=$1", [id]),
      ).rejects.toThrow("발행된 계약서는 수정할 수 없습니다");
    });
    await inRollbackTx(c, async () => {
      const appId = await seed();
      const id = await issued(appId);
      const ok = await c.query("update public.supply_contracts set pdf_url=$2 where id=$1 returning id", [id, `${id}.pdf`]);
      expect(ok.rowCount).toBe(1);
    });
  });

  test("issued: 견적/고객 FK SET NULL 연쇄는 허용(다른 값으로 변경은 차단)", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asService(c);
      const q = await c.query("insert into public.quotes (application_id, status) values ($1,'issued') returning id", [appId]);
      const r = await c.query(
        "insert into public.supply_contracts (application_id, quote_id) values ($1,$2) returning id",
        [appId, q.rows[0].id],
      );
      await c.query("update public.supply_contracts set status='issued' where id=$1", [r.rows[0].id]);
      await c.query("delete from public.quotes where id=$1", [q.rows[0].id]);
      const row = await c.query("select quote_id from public.supply_contracts where id=$1", [r.rows[0].id]);
      expect(row.rows[0].quote_id).toBeNull();
    });
  });

  test("issued: 다른 견적으로 변경·draft 되돌리기·terms_version 변경 거부", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      const id = await issued(appId);
      await asService(c);
      const q = await c.query("insert into public.quotes (application_id, status) values ($1,'issued') returning id", [appId]);
      await expect(
        c.query("update public.supply_contracts set quote_id=$2 where id=$1", [id, q.rows[0].id]),
      ).rejects.toThrow("발행된 계약서는 수정할 수 없습니다");
    });
    await inRollbackTx(c, async () => {
      const id = await issued(await seed());
      await expect(
        c.query("update public.supply_contracts set status='draft' where id=$1", [id]),
      ).rejects.toThrow("발행된 계약서는 수정할 수 없습니다");
    });
    await inRollbackTx(c, async () => {
      const id = await issued(await seed());
      await expect(
        c.query("update public.supply_contracts set terms_version='2030-01' where id=$1", [id]),
      ).rejects.toThrow("발행된 계약서는 수정할 수 없습니다");
    });
  });

  test("사용자 INSERT 는 status='issued' 로 넣어도 draft, created_by 위조는 본인으로 덮어씀", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asUser(c, UID.sales1);
      const r = await c.query(
        `insert into public.supply_contracts (application_id, status, issued_at, terms_version, pdf_url, created_by)
         values ($1,'issued',now(),'2026-01','x.pdf',$2) returning status, issued_at, terms_version, pdf_url, created_by`,
        [appId, UID.sales2],
      );
      expect(r.rows[0]).toEqual({ status: "draft", issued_at: null, terms_version: null, pdf_url: null, created_by: UID.sales1 });
    });
  });

  test("발행본을 만든 계정 완전 삭제 시 created_by 가 NULL 로(삭제 성공)", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asPostgres(c);
      const r = await c.query(
        "insert into public.supply_contracts (application_id, created_by) values ($1,$2) returning id",
        [appId, UID.sales2],
      );
      const id = r.rows[0].id as string;
      await c.query("update public.supply_contracts set status='issued' where id=$1", [id]);
      await c.query("delete from public.profiles where id=$1", [UID.sales2]);
      const after = await c.query("select created_by from public.supply_contracts where id=$1", [id]);
      expect(after.rows[0].created_by).toBeNull();
    });
  });

  test("draft→issued 전환 성공 + issued_at·terms_version 서버 강제", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asUser(c, UID.sales1);
      const r = await c.query(INS, [appId, 1]);
      const up = await c.query(
        "update public.supply_contracts set status='issued', issued_at='2000-01-01' where id=$1 returning status, terms_version, issued_at",
        [r.rows[0].id],
      );
      expect(up.rows[0].status).toBe("issued");
      expect(up.rows[0].terms_version).toBe("2026-01");
      expect(new Date(up.rows[0].issued_at).getFullYear()).toBeGreaterThan(2020);
    });
  });

  test("seq_no·version 은 draft 에서도 동결", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asUser(c, UID.sales1);
      const r = await c.query(INS, [appId, 1]);
      const up = await c.query(
        "update public.supply_contracts set seq_no='X', version=9 where id=$1 returning seq_no, version",
        [r.rows[0].id],
      );
      expect(up.rows[0].seq_no).toBe(r.rows[0].seq_no);
      expect(up.rows[0].version).toBe(1);
    });
  });
});

describe("supply_contracts — 삭제·버킷", () => {
  test("DELETE: 영업 0행, users.manage 성공", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asService(c);
      const r = await c.query(INS, [appId, 1]);
      await asUser(c, UID.sales1);
      const d1 = await c.query("delete from public.supply_contracts where id=$1", [r.rows[0].id]);
      expect(d1.rowCount).toBe(0);
      await asUser(c, UID.admin);
      const d2 = await c.query("delete from public.supply_contracts where id=$1", [r.rows[0].id]);
      expect(d2.rowCount).toBe(1);
    });
  });

  test("버킷: 타 담당 0행, 배정자 1행", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await asService(c);
      const r = await c.query(INS, [appId, 1]);
      const name = `${r.rows[0].id}.pdf`;
      await c.query(
        "insert into storage.objects (bucket_id, name, metadata) values ('supply-contracts', $1, '{\"size\":1024}'::jsonb)",
        [name],
      );
      const q = "select name from storage.objects where bucket_id='supply-contracts'";
      await asUser(c, UID.sales2);
      expect((await c.query(q)).rowCount).toBe(0);
      await asUser(c, UID.sales1);
      expect((await c.query(q)).rowCount).toBe(1);
    });
  });
});
