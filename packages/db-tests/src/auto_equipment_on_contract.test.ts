import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "pg";
import { asPostgres, asUser, inRollbackTx, makeClient, seedAuthUser, UID } from "./helpers";

// 계약완료(delivered) 전환 시 마지막 발행 견적의 장비 품목 → 고객 보유장비(company_equipment) 자동 등록.
let c: Client;
beforeAll(async () => {
  c = await makeClient();
});
afterAll(async () => {
  await c.end();
});

const EQ_A = "aaaaaaaa-0000-4000-8000-00000000000a";
const EQ_B = "bbbbbbbb-0000-4000-8000-00000000000b";

async function base(): Promise<void> {
  await asPostgres(c);
  await seedAuthUser(c, UID.sales1, "s1@jhtech.test");
  await c.query("update public.profiles set permissions='{applications.status,quotes.write}' where id=$1", [UID.sales1]);
  await c.query(
    "insert into public.equipment (id,name,base_price,status) values ($1,'장비A',1,'active'),($2,'장비B',1,'active')",
    [EQ_A, EQ_B],
  );
}

async function company(name: string, extra: { biz_no?: string; source_application_id?: string } = {}): Promise<string> {
  const r = await c.query(
    "insert into public.companies (name,biz_no,source_application_id) values ($1,$2,$3) returning id",
    [name, extra.biz_no ?? null, extra.source_application_id ?? null],
  );
  return r.rows[0].id as string;
}

async function app(fields: { company_id?: string; biz_no?: string; status?: string } = {}): Promise<string> {
  const r = await c.query(
    "insert into public.applications (company,biz_no,assignee_id,company_id) values ('고객사',$1,$2,$3) returning id",
    [fields.biz_no ?? null, UID.sales1, fields.company_id ?? null],
  );
  const id = r.rows[0].id as string;
  await c.query("update public.applications set status=$2 where id=$1", [id, fields.status ?? "quote_sent"]);
  return id;
}

async function quote(appId: string, version: number, items: unknown[], opts: { status?: string; delivery?: string } = {}) {
  await c.query(
    `insert into public.quotes (application_id, version, status, assignee_id, items, options, delivery_date)
     values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7)`,
    [
      appId,
      version,
      opts.status ?? "issued",
      UID.sales1,
      JSON.stringify(items),
      JSON.stringify([{ name: "옵션", unitPrice: 1, quantity: 1, equipmentId: EQ_B }]),
      opts.delivery ?? null,
    ],
  );
}

const line = (equipmentId: string | undefined, quantity = 1) => ({ name: "품목", unitPrice: 1, quantity, ...(equipmentId ? { equipmentId } : {}) });

async function owned(companyId: string) {
  await asPostgres(c);
  const r = await c.query(
    "select equipment_id, purchased_at::text, source_application_id from public.company_equipment where company_id=$1 order by equipment_id",
    [companyId],
  );
  return r.rows as { equipment_id: string; purchased_at: string | null; source_application_id: string | null }[];
}

async function contract(appId: string) {
  await c.query("update public.applications set status='delivered' where id=$1", [appId]);
}

describe("계약완료 시 보유장비 자동 등록", () => {
  test("견적 장비 품목만 수량만큼 등록 — 직접입력·옵션 제외, 구매일=납품일, 출처 의뢰 기록", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("연결고객");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A, 2), line(undefined), line(EQ_B)], { delivery: "2026-12-24" });
      await contract(a);
      const rows = await owned(co);
      expect(rows.map((r) => r.equipment_id)).toEqual([EQ_A, EQ_A, EQ_B]);
      expect(rows.every((r) => r.purchased_at === "2026-12-24" && r.source_application_id === a)).toBe(true);
    });
  });

  test("견적요청 후 고객등록(companies.source_application_id)으로 연결된 고객에도 등록", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const a = await app();
      const co = await company("등록고객", { source_application_id: a });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      expect((await owned(co)).map((r) => r.equipment_id)).toEqual([EQ_A]);
    });
  });

  test("사업자번호로 연결 — 견적 쪽 하이픈 표기 차이 무시(고객 biz_no는 10자리 고유)", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("번호고객", { biz_no: "1234567890" });
      const a = await app({ biz_no: "123-45-67890" });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      expect(await owned(co)).toHaveLength(1);
    });
  });

  test("마지막 발행 버전 기준 — 초안·이전 버전 품목은 무시", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("버전고객");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await quote(a, 2, [line(EQ_B)]);
      await quote(a, 3, [line(EQ_A, 5)], { status: "draft" });
      await contract(a);
      expect((await owned(co)).map((r) => r.equipment_id)).toEqual([EQ_B]);
    });
  });

  test("발행 견적이 없거나 고객 미연결이면 등록 없이 상태만 바뀐다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("초안만");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)], { status: "draft" });
      await contract(a);
      expect(await owned(co)).toHaveLength(0);
      const b = await app();
      await quote(b, 1, [line(EQ_A)]);
      await contract(b);
      expect((await c.query("select status from public.applications where id=$1", [b])).rows[0].status).toBe("delivered");
    });
  });

  test("다시 계약완료로 돌아와도 중복 등록하지 않는다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("재전환");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      await c.query("update public.applications set status='collecting' where id=$1", [a]);
      await contract(a);
      expect(await owned(co)).toHaveLength(1);
    });
  });

  test("잘못된·없는 장비 id는 건너뛰고 상태 변경은 성공", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("불량id");
      const a = await app({ company_id: co });
      await quote(a, 1, [line("not-a-uuid"), line("cccccccc-0000-4000-8000-00000000000c"), line(EQ_A)]);
      await contract(a);
      expect((await owned(co)).map((r) => r.equipment_id)).toEqual([EQ_A]);
    });
  });

  test("고객 수정 권한 없는 담당 영업이 상태를 바꿔도 등록된다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("영업변경");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await asUser(c, UID.sales1);
      const r = await c.query("update public.applications set status='delivered' where id=$1 returning id", [a]);
      expect(r.rowCount).toBe(1);
      expect(await owned(co)).toHaveLength(1);
    });
  });

  test("source_application_id는 수정으로 바꿀 수 없다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("불변");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      await c.query("update public.company_equipment set source_application_id=null, note='x' where company_id=$1", [co]);
      expect((await owned(co))[0].source_application_id).toBe(a);
    });
  });
  test("의뢰를 삭제해도 보유장비는 남고 출처만 비워진다(삭제가 막히지 않음)", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("삭제출처");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      const del = await c.query("delete from public.applications where id=$1", [a]);
      expect(del.rowCount).toBe(1);
      const rows = await owned(co);
      expect(rows).toHaveLength(1);
      expect(rows[0].source_application_id).toBeNull();
    });
  });
  test("견적에 납품일이 없으면 구입일 = 계약완료로 바꾼 날(KST)", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const co = await company("납품일없음");
      const a = await app({ company_id: co });
      await quote(a, 1, [line(EQ_A)]);
      await contract(a);
      const today = (await c.query("select (now() at time zone 'Asia/Seoul')::date::text d")).rows[0].d as string;
      expect((await owned(co))[0].purchased_at).toBe(today);
    });
  });
});
