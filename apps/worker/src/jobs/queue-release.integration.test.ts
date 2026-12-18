import { afterAll, describe, expect, test } from "vitest";
import { createServiceClient } from "@jhtechsaas/shared";
import { releaseJob, type Job } from "./queue";

// 통합 테스트 — 로컬 Supabase. 모르는 잡 타입 되돌리기가 실제 jobs 행을 대기열로 돌려놓고,
// 1분 지연 동안 claim_next_job이 다시 집지 않는지(구버전 워커가 같은 잡을 쉼 없이 돌지 않는지) 확인.
const URL = "http://127.0.0.1:54321";
const KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const supabase = createServiceClient(URL, KEY);
const TYPE = "__release_test_future_type";

describe("releaseJob(통합)", () => {
  afterAll(async () => {
    await supabase.from("jobs").delete().eq("type", TYPE);
  });

  test("processing 잡을 queued·시도횟수 원복·1분 지연으로 되돌리고, 지연 중엔 claim되지 않는다", async () => {
    const { data, error } = await supabase
      .from("jobs")
      .insert({ type: TYPE, payload: {}, status: "processing", attempts: 1 })
      .select("id, type, payload, attempts, status")
      .single();
    expect(error).toBeNull();
    const job = data as Job;

    await releaseJob(supabase, job, `모르는 잡 타입: ${TYPE}`);

    const { data: row } = await supabase.from("jobs").select("status, attempts, run_after, last_error").eq("id", job.id).single();
    expect(row!.status).toBe("queued");
    expect(row!.attempts).toBe(0);
    expect(Date.parse(row!.run_after as string)).toBeGreaterThan(Date.now() + 30_000);
    expect(row!.last_error).toContain(TYPE);

    // 지연 중에는 다른 워커가 집지 않는다(대기 중인 다른 잡이 있으면 그걸 집을 수 있으니 id로만 판정)
    const { data: claimed } = await supabase.rpc("claim_next_job");
    expect((claimed as { id?: string } | null)?.id).not.toBe(job.id);
    if (claimed) {
      // 남의 잡을 집었으면 되돌려 놓는다(테스트 부작용 최소화)
      await supabase.from("jobs").update({ status: "queued" }).eq("id", (claimed as { id: string }).id);
    }
  });
});
