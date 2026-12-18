// 전체 행 조회 — Supabase(PostgREST)는 한 번에 최대 1,000행(max_rows)만 돌려주고 잘린 사실을
// 에러로 알리지 않는다. 고객 마스터(운영 1,284행)처럼 "전부"가 필요한 조회는 이 함수로 나눠 받는다.
// fetchPage는 반드시 안정 정렬(.order("id") 등) + .range(from, to)를 적용한 조회여야 한다
// (정렬이 없으면 페이지 사이에 행이 겹치거나 빠질 수 있다).
export const PAGE_SIZE = 1000;

type PageResult<T, E> = { data: T[] | null; error: E | null };

export async function fetchAllPages<T, E = unknown>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T, E>>,
): Promise<{ data: T[]; error: E | null }> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    // 중간 실패 시 부분 결과를 정상처럼 돌려주지 않는다(호출부가 에러 처리 규약을 따르게).
    if (error) return { data: [], error };
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) return { data: out, error: null };
  }
}
