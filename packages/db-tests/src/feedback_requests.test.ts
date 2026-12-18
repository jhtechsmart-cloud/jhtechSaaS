import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "pg";
import { asPostgres, asUser, inRollbackTx, makeClient, seedAuthUser, UID } from "./helpers";

// 수정요청(feedback_requests) — 직원은 본인 글만, 답변·전체 열람은 feedback.manage를 "직접" 가진 계정만
// (users.manage 자동 통과 없음 — 사용자 결정: 담당자 1명). 알림은 jobs(feedback_notice)로 워커가 메일 발송.
let c: Client;
beforeAll(async () => {
  c = await makeClient();
});
afterAll(async () => {
  await c.end();
});

const photo = (uid: string, n: number) => `${uid}/0000000${n}-0000-4000-8000-000000000000.jpg`;

async function base(): Promise<void> {
  await asPostgres(c);
  await seedAuthUser(c, UID.admin, "admin@jhtech.test"); // 관리자(users.manage)만 — 수정요청 관리자 아님
  await seedAuthUser(c, UID.sales1, "s1@jhtech.test"); // 작성자
  await seedAuthUser(c, UID.sales2, "s2@jhtech.test"); // 수정요청 담당(feedback.manage 직접 보유)
  await c.query("update public.profiles set permissions='{users.manage}' where id=$1", [UID.admin]);
  await c.query("update public.profiles set permissions='{quotes.write}', name='영업1' where id=$1", [UID.sales1]);
  await c.query("update public.profiles set permissions='{feedback.manage}' where id=$1", [UID.sales2]);
}

async function submit(uid: string, extra: Record<string, unknown> = {}): Promise<string> {
  await asUser(c, uid);
  const r = await c.query(
    "insert into public.feedback_requests (title, body, photos, created_by, status, reply) values ($1,$2,$3,$4,$5,$6) returning id",
    [
      extra.title ?? "견적 저장 오류",
      extra.body ?? "저장 버튼을 누르면 멈춥니다",
      extra.photos ?? [],
      extra.created_by ?? uid,
      extra.status ?? "open",
      extra.reply ?? null,
    ],
  );
  return r.rows[0].id as string;
}

async function row(id: string) {
  await asPostgres(c);
  return (await c.query("select * from public.feedback_requests where id=$1", [id])).rows[0];
}

async function jobs(id: string) {
  await asPostgres(c);
  const r = await c.query(
    "select payload->>'kind' kind from public.jobs where type='feedback_notice' and payload->>'feedback_id'=$1 order by payload->>'kind'",
    [id],
  );
  return r.rows.map((x) => x.kind as string);
}

describe("수정요청 작성", () => {
  test("작성자·작성자명·상태는 서버가 정한다(위조 불가) + 새 요청 알림 잡 등록", async () => {
    await inRollbackTx(c, async () => {
      await base();
      // 다른 사람 명의로 넣어도 로그인한 본인으로 기록된다
      const id = await submit(UID.sales1, { created_by: UID.sales2 });
      expect((await row(id)).created_by).toBe(UID.sales1);
    });
    await inRollbackTx(c, async () => {
      await base();
      const id = await submit(UID.sales1, { status: "done", reply: "가짜 답변" });
      const r = await row(id);
      expect(r.created_by).toBe(UID.sales1);
      expect(r.author_name).toBe("영업1");
      expect(r.status).toBe("open");
      expect(r.reply).toBeNull();
      expect(await jobs(id)).toEqual(["new"]);
    });
  });

  test("사진은 본인 폴더 경로·최대 3장만", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const id = await submit(UID.sales1, { photos: [photo(UID.sales1, 1), photo(UID.sales1, 2)] });
      expect((await row(id)).photos).toHaveLength(2);
    });
    await inRollbackTx(c, async () => {
      await base();
      await expect(submit(UID.sales1, { photos: [photo(UID.sales2, 1)] })).rejects.toThrow();
    });
    await inRollbackTx(c, async () => {
      await base();
      await expect(
        submit(UID.sales1, { photos: [1, 2, 3, 4].map((n) => photo(UID.sales1, n)) }),
      ).rejects.toThrow();
    });
  });

  test("제목·내용은 비울 수 없다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      await expect(submit(UID.sales1, { title: "  " })).rejects.toThrow();
    });
  });
});

describe("수정요청 열람 범위", () => {
  test("작성자는 본인 글만, 다른 직원·관리자(users.manage만)는 못 본다, 담당(feedback.manage)은 전체", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const id = await submit(UID.sales1);
      const see = async (uid: string) => {
        await asUser(c, uid);
        return (await c.query("select id from public.feedback_requests where id=$1", [id])).rowCount;
      };
      expect(await see(UID.sales1)).toBe(1);
      expect(await see(UID.admin)).toBe(0);
      expect(await see(UID.sales2)).toBe(1);
    });
  });
});

describe("답변", () => {
  test("담당만 답변·상태 변경 가능, 답변자·시각 자동 기록 + 작성자 알림 잡", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const id = await submit(UID.sales1);
      await asUser(c, UID.sales1);
      expect((await c.query("update public.feedback_requests set reply='셀프' where id=$1", [id])).rowCount).toBe(0);
      await asUser(c, UID.admin);
      expect((await c.query("update public.feedback_requests set reply='관리자' where id=$1", [id])).rowCount).toBe(0);
      await asUser(c, UID.sales2);
      const u = await c.query(
        "update public.feedback_requests set reply='수정했습니다', status='done', title='바꿔치기' where id=$1",
        [id],
      );
      expect(u.rowCount).toBe(1);
      const r = await row(id);
      expect(r.reply).toBe("수정했습니다");
      expect(r.status).toBe("done");
      expect(r.title).toBe("견적 저장 오류"); // 원문은 불변
      expect(r.replied_by).toBe(UID.sales2);
      expect(r.replied_at).not.toBeNull();
      expect(await jobs(id)).toEqual(["new", "reply"]);
    });
  });

  test("상태만 처리중으로 바꾸면 알림 없음", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const id = await submit(UID.sales1);
      await asUser(c, UID.sales2);
      await c.query("update public.feedback_requests set status='in_progress' where id=$1", [id]);
      expect(await jobs(id)).toEqual(["new"]);
    });
  });
});

describe("사진 저장소(feedback-photos)", () => {
  test("본인 폴더에만 올리고, 다른 직원은 못 읽고, 담당은 읽는다", async () => {
    await inRollbackTx(c, async () => {
      await base();
      const path = photo(UID.sales1, 1);
      await asUser(c, UID.sales1);
      await c.query("insert into storage.objects (bucket_id, name, owner) values ('feedback-photos', $1, $2)", [path, UID.sales1]);
      await expect(
        c.query("insert into storage.objects (bucket_id, name) values ('feedback-photos', $1)", [photo(UID.sales2, 1)]),
      ).rejects.toThrow();
    });
    await inRollbackTx(c, async () => {
      await base();
      const path = photo(UID.sales1, 1);
      await asPostgres(c);
      await c.query("insert into storage.objects (bucket_id, name) values ('feedback-photos', $1)", [path]);
      const read = async (uid: string) => {
        await asUser(c, uid);
        return (await c.query("select 1 from storage.objects where bucket_id='feedback-photos' and name=$1", [path])).rowCount;
      };
      expect(await read(UID.sales1)).toBe(1);
      expect(await read(UID.admin)).toBe(0);
      expect(await read(UID.sales2)).toBe(1);
    });
  });
});
