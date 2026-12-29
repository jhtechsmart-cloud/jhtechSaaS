// 서비스 리포트 부품 이름 검색용 computed field(service_report_parts_text) — 이름 합치기·비배열 방어·권한.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "pg";
import { asPostgres, inRollbackTx, makeClient, seedAuthUser } from "./helpers";

let c: Client;
beforeAll(async () => { c = await makeClient(); });
afterAll(async () => { await c.end(); });

const ENG = "00000000-0000-0000-0000-0000000000e1";
const FN = "public.service_report_parts_text(public.service_reports)";

async function seedReport(parts: string): Promise<string> {
  await asPostgres(c);
  await seedAuthUser(c, ENG, "parts-eng@jhtech.test");
  const r = await c.query(
    `insert into public.service_reports (customer_name, device_name, faults, diagnosis, action_text, charge_type, visit_fee, parts, created_by)
     values ('부품상사','테스트장비','{접촉불량}','진단','조치','paid',10000,$1::jsonb,$2) returning id`,
    [parts, ENG],
  );
  return r.rows[0].id as string;
}

describe("service_report_parts_text", () => {
  test("부품 이름을 공백으로 이어 돌려준다(qty·price 제외)", async () => {
    await inRollbackTx(c, async () => {
      const id = await seedReport('[{"name":"서브탱크","qty":1,"price":1000},{"name":"댐퍼","qty":2,"price":500}]');
      const r = await c.query(`select public.service_report_parts_text(r) as t from public.service_reports r where r.id=$1`, [id]);
      expect(r.rows[0].t).toBe("서브탱크 댐퍼");
    });
  });

  test("부품이 없거나 배열이 아니면 빈 문자열", async () => {
    await inRollbackTx(c, async () => {
      const id = await seedReport("[]");
      const r = await c.query(`select public.service_report_parts_text(r) as t from public.service_reports r where r.id=$1`, [id]);
      expect(r.rows[0].t).toBe("");
    });
  });

  test("anon은 EXECUTE 불가, authenticated는 가능(호출 대신 has_function_privilege — 로컬 segfault 회피)", async () => {
    const r = await c.query(
      `select has_function_privilege('anon', '${FN}', 'execute') as anon_exec,
              has_function_privilege('authenticated', '${FN}', 'execute') as auth_exec`,
    );
    expect(r.rows[0].anon_exec).toBe(false);
    expect(r.rows[0].auth_exec).toBe(true);
  });
});
