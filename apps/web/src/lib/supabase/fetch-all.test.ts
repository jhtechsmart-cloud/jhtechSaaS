import { describe, expect, it } from "vitest";
import { fetchAllPages } from "./fetch-all";

// 서버 상한(PostgREST max_rows=1000)을 흉내 내는 가짜 페이지 조회기.
function fakeTable(total: number, cap = 1000) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const fetchPage = async (from: number, to: number) => {
    calls.push([from, to]);
    // 서버는 요청 범위와 상관없이 최대 cap행만 돌려준다
    return { data: rows.slice(from, Math.min(to + 1, from + cap)), error: null };
  };
  return { fetchPage, calls };
}

describe("fetchAllPages — 1,000행 상한을 넘는 전체 조회", () => {
  it("1,284행이면 1,000 + 284로 나눠 전부 가져온다(운영 고객 수 재현)", async () => {
    const t = fakeTable(1284);
    const r = await fetchAllPages(t.fetchPage);
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(1284);
    expect(r.data[1283]).toEqual({ id: 1283 });
    expect(t.calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("정확히 1,000행이면 다음 페이지(0행)를 확인하고 멈춘다", async () => {
    const t = fakeTable(1000);
    const r = await fetchAllPages(t.fetchPage);
    expect(r.data).toHaveLength(1000);
    expect(t.calls).toHaveLength(2);
  });

  it("0행이면 빈 배열", async () => {
    const r = await fetchAllPages(fakeTable(0).fetchPage);
    expect(r).toEqual({ data: [], error: null });
  });

  it("중간 페이지 에러는 그대로 전달(부분 결과를 정상으로 위장하지 않음)", async () => {
    let n = 0;
    const r = await fetchAllPages(async (from) => {
      n++;
      if (from === 0) return { data: Array.from({ length: 1000 }, (_, i) => ({ id: i })), error: null };
      return { data: null, error: { message: "boom" } };
    });
    expect(n).toBe(2);
    expect(r.data).toEqual([]);
    expect(r.error).toEqual({ message: "boom" });
  });
});
