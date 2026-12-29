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

// ---- 작성·발행 RPC + PDF 잡 ----
// 예외 후에도 트랜잭션이 계속되도록 savepoint 로 감싸 거부 단언.
async function expectRejects(sql: string, params: unknown[], msg: string): Promise<void> {
  await c.query("savepoint sp");
  await expect(c.query(sql, params)).rejects.toThrow(msg);
  await c.query("rollback to savepoint sp");
}

const PAY = Object.fromEntries(
  ["deposit", "interim1", "interim2", "interim3", "balance", "vat"].map((k) => [k, { method: "", amount: null, date: null, note: "" }]),
);
function det(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    items: [{ category: "프린터", model: "M1", qty: "1set", details: ["a", "b"] }],
    specialNotes: [],
    payments: PAY,
    ...over,
  });
}
const UP = "select public.upsert_supply_contract($1,$2::jsonb,$3) as id";

async function seedQuote(appId: string, status = "issued", version = 1): Promise<string> {
  await asPostgres(c);
  const q = await c.query(
    "insert into public.quotes (application_id, version, status) values ($1,$2,$3) returning id",
    [appId, version, status],
  );
  return q.rows[0].id as string;
}

describe("supply_contracts — upsert/issue RPC", () => {
  test("upsert: draft v1 생성, 재호출은 같은 id(제자리 갱신), 최신 발행 견적 연결", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId, "issued", 1);
      const q2 = await seedQuote(appId, "issued", 2);
      await seedQuote(appId, "draft", 3);
      await asUser(c, UID.sales1);
      const a = (await c.query(UP, [appId, det(), null])).rows[0].id as string;
      const b = (await c.query(UP, [appId, det({ specialNotes: ["x"] }), null])).rows[0].id as string;
      expect(b).toBe(a);
      const row = (await c.query("select status, version, quote_id, details from public.supply_contracts where id=$1", [a])).rows[0];
      expect(row.status).toBe("draft");
      expect(row.version).toBe(1);
      expect(row.quote_id).toBe(q2);
      expect(row.details.specialNotes).toEqual(["x"]);
    });
  });

  test("issue: issued + jobs contract_pdf 1건, 발행 후 upsert 는 v2 draft(seq_no 동일, 견적 상속)", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      const q1 = await seedQuote(appId, "issued", 1);
      await asUser(c, UID.sales1);
      const id = (await c.query(UP, [appId, det(), null])).rows[0].id as string;
      await c.query("select public.issue_supply_contract($1)", [id]);
      const row = (await c.query("select status, terms_version, issued_at, seq_no from public.supply_contracts where id=$1", [id])).rows[0];
      expect(row.status).toBe("issued");
      expect(row.terms_version).toBe("2026-01");
      expect(row.issued_at).not.toBeNull();
      await asService(c);
      const jobs = await c.query("select payload from public.jobs where type='contract_pdf'");
      expect(jobs.rowCount).toBe(1);
      expect(jobs.rows[0].payload.supply_contract_id).toBe(id);
      await asUser(c, UID.sales1);
      const v2 = (await c.query(UP, [appId, det(), null])).rows[0].id as string;
      expect(v2).not.toBe(id);
      const r2 = (await c.query("select status, version, seq_no, quote_id from public.supply_contracts where id=$1", [v2])).rows[0];
      expect(r2.status).toBe("draft");
      expect(r2.version).toBe(2);
      expect(r2.seq_no).toBe(row.seq_no);
      expect(r2.quote_id).toBe(q1);
      // 이미 발행된 계약서 재발행은 거부
      await expect(c.query("select public.issue_supply_contract($1)", [id])).rejects.toThrow("작성 중인 계약서만 발행할 수 있습니다");
    });
  });

  test("타 담당 영업 upsert/issue 거부", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId);
      await asUser(c, UID.sales1);
      const id = (await c.query(UP, [appId, det(), null])).rows[0].id as string;
      await asUser(c, UID.sales2);
      await expectRejects(UP, [appId, det(), null], "접근 권한");
      await expect(c.query("select public.issue_supply_contract($1)", [id])).rejects.toThrow();
    });
  });

  test("quotes.write 없는 배정자 거부", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId);
      await asPostgres(c);
      await c.query("update public.profiles set permissions='{}' where id=$1", [UID.sales1]);
      await asUser(c, UID.sales1);
      await expectRejects(UP, [appId, det(), null], "권한");
    });
  });

  test("발행 견적이 없으면(draft 견적만) 예외", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId, "draft");
      await asUser(c, UID.sales1);
      await expectRejects(UP, [appId, det(), null], "발행된 견적이 있어야 계약서를 만들 수 있습니다");
    });
  });

  test("서버 검증: 상세내역 합 7줄·품목 4행·품목 0행·특기 4줄·payments 키 누락 예외", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId);
      await asUser(c, UID.sales1);
      const it = (n: number) => ({ category: "", model: "m", qty: "1", details: Array.from({ length: n }, (_, i) => `d${i}`) });
      await expectRejects(UP, [appId, det({ items: [it(4), it(3)] }), null], "상세내역");
      await expectRejects(UP, [appId, det({ items: [it(0), it(0), it(0), it(0)] }), null], "품목");
      await expectRejects(UP, [appId, det({ items: [] }), null], "품목");
      await expectRejects(UP, [appId, det({ specialNotes: ["1", "2", "3", "4"] }), null], "특기사항");
      const { vat: _vat, ...rest } = PAY as Record<string, unknown>;
      await expectRejects(UP, [appId, det({ payments: rest }), null], "대금");
      // 경계: 합 6줄은 통과
      await c.query(UP, [appId, det({ items: [it(3), it(3)] }), null]);
    });
  });

  test("p_quote_id: 다른 의뢰/draft 견적은 거부, 같은 의뢰 발행 견적은 채택·유지", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      const q1 = await seedQuote(appId, "issued", 1);
      await seedQuote(appId, "issued", 2);
      const qd = await seedQuote(appId, "draft", 3);
      await asPostgres(c);
      const other = await c.query(
        "insert into public.applications (company, email, assignee_id) values ('타사','o@x.com',$1) returning id",
        [UID.sales1],
      );
      const qo = await seedQuote(other.rows[0].id as string);
      await asUser(c, UID.sales1);
      await expectRejects(UP, [appId, det(), qo], "견적");
      await expectRejects(UP, [appId, det(), qd], "견적");
      const id = (await c.query(UP, [appId, det(), q1])).rows[0].id as string;
      expect((await c.query("select quote_id from public.supply_contracts where id=$1", [id])).rows[0].quote_id).toBe(q1);
      // p_quote_id 생략 시 기존 값 유지
      await c.query(UP, [appId, det(), null]);
      expect((await c.query("select quote_id from public.supply_contracts where id=$1", [id])).rows[0].quote_id).toBe(q1);
    });
  });

  test("company_id = applications.company_id", async () => {
    await inRollbackTx(c, async () => {
      const appId = await seed();
      await seedQuote(appId);
      await asPostgres(c);
      const co = await c.query("insert into public.companies (name) values ('고객사') returning id");
      await c.query("update public.applications set company_id=$2 where id=$1", [appId, co.rows[0].id]);
      await asUser(c, UID.sales1);
      const id = (await c.query(UP, [appId, det(), null])).rows[0].id as string;
      expect((await c.query("select company_id from public.supply_contracts where id=$1", [id])).rows[0].company_id).toBe(co.rows[0].id);
    });
  });

  test("함수 권한: anon 실행 불가, authenticated 가능", async () => {
    await asPostgres(c);
    for (const fn of ["upsert_supply_contract(uuid,jsonb,uuid)", "issue_supply_contract(uuid)"]) {
      const r = await c.query(
        "select has_function_privilege('anon', $1, 'execute') as a, has_function_privilege('authenticated', $1, 'execute') as u",
        [`public.${fn}`],
      );
      expect(r.rows[0]).toEqual({ a: false, u: true });
    }
  });
});
