"use client";
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "./Icon";

// 상단바 통합 검색 — Enter 시 /admin/search?q= 로 이동(next/form: 클라 내비게이션 + JS 없이도 동작).
// 검색 결과 화면에선 현재 검색어를 입력칸에 유지한다(key로 검색어가 바뀌면 다시 채움).
export function GlobalSearchBox() {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === "/admin/search" ? (params.get("q") ?? "") : "";

  return (
    <Form
      action="/admin/search"
      role="search"
      className="flex max-w-md flex-1 items-center gap-2 rounded-lg border border-border bg-bg px-3 py-2 text-muted focus-within:border-accent"
    >
      <Icon name="search" size={16} />
      <input
        key={current}
        type="search"
        name="q"
        defaultValue={current}
        aria-label="통합 검색"
        placeholder="통합 검색 (업체명, 접수번호, 사업자번호)"
        maxLength={50}
        className="min-w-0 flex-1 bg-transparent text-small text-text outline-none placeholder:text-muted"
      />
    </Form>
  );
}
