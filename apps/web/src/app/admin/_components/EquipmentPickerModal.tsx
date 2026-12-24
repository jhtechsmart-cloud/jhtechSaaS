"use client";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { publicImageUrl } from "@/lib/equipment/images";
import { SpecGroupIcon } from "@/components/SpecGroupIcon";
import { groupEquipmentOptions } from "@/lib/equipment/option-groups";
import {
  filterPickerItems,
  moveActiveIndex,
  pickerSubChips,
  pickerTopTabs,
  type PickerItem,
} from "@/lib/equipment/picker-filter";

// 장비 선택 모달 — 견적 장비 선택·보유장비 선택 공용. 검색(장비명·모델명) + 분류 탭/소분류 칩 +
// 분류 헤더별 목록. 필터·정렬 로직은 lib/equipment(순수)에 있고 여기는 화면·키보드만 담당.
export function EquipmentPickerModal({
  catalog,
  value,
  clearLabel = "선택 해제",
  hideClear = false,
  onSelect,
  onClose,
}: {
  catalog: PickerItem[];
  value: string; // 현재 선택된 장비 id(없으면 "")
  clearLabel?: string; // 선택 해제 버튼 문구
  hideClear?: boolean; // 해제 버튼 숨김(새 줄 추가 진입 — 해제가 무의미)
  onSelect: (id: string) => void; // 선택 id(해제 시 "")
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [top, setTop] = useState<string | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const tabs = useMemo(() => pickerTopTabs(catalog), [catalog]);
  const chips = useMemo(() => pickerSubChips(catalog, top), [catalog, top]);
  const filtered = useMemo(() => filterPickerItems(catalog, { query, top, sub }), [catalog, query, top, sub]);
  const groups = useMemo(() => groupEquipmentOptions(filtered), [filtered]);
  // 화면 표시 순서 = 방향키 이동 순서
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  // 열릴 때 검색창 포커스 · 닫힐 때 직전 포커스(트리거 버튼) 복귀 · ESC 닫기
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  // 활성 행이 스크롤 밖이면 보이게
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, flat]);

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => moveActiveIndex(a, e.key === "ArrowDown" ? 1 : -1, flat.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = flat[active];
      if (pick) onSelect(pick.id);
    }
  }

  const tabBtn = (on: boolean) =>
    `min-h-9 shrink-0 rounded-full border px-3 py-1 text-small font-semibold ${
      on ? "border-accent bg-accent text-white" : "border-border bg-surface text-muted hover:text-text"
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="장비 선택"
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(640px,85dvh)] w-full max-w-4xl flex-col gap-3 rounded-t-2xl bg-surface p-5 shadow-card sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3">
          <h2 className="text-h2 font-semibold text-text">장비 선택</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="min-h-11 min-w-11 rounded-full text-muted hover:bg-surface-2">
            ✕
          </button>
        </div>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onInputKey}
          placeholder="장비명·모델명 검색"
          aria-label="장비 검색"
          className="min-h-10 shrink-0 rounded-md border border-border bg-surface px-3 text-body text-text"
        />
        <div role="tablist" aria-label="분류" className="-mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1">
          {[null, ...tabs].map((t) => (
            <button
              key={t ?? "__all"}
              type="button"
              role="tab"
              aria-selected={top === t}
              onClick={() => {
                setTop(t);
                setSub(null);
                setActive(0);
              }}
              className={tabBtn(top === t)}
            >
              {t ?? "전체"}
            </button>
          ))}
        </div>
        {/* 소분류 칩 줄 — 있든 없든 높이를 고정해 모달이 흔들리지 않게 한다 */}
        <div className="flex h-8 shrink-0 items-center gap-2 overflow-x-auto" aria-label="소분류">
          {chips.length === 0 ? (
            <span className="text-micro text-faint">{top === null ? "분류 탭을 고르면 소분류로 좁힐 수 있습니다" : "소분류 없음"}</span>
          ) : (
            [null, ...chips].map((c) => (
              <button
                key={c ?? "__all"}
                type="button"
                aria-pressed={sub === c}
                onClick={() => {
                  setSub(c);
                  setActive(0);
                }}
                className={`shrink-0 rounded-full border px-3 py-1 text-micro font-semibold ${
                  sub === c ? "border-accent bg-accent-soft text-accent" : "border-border bg-surface text-muted"
                }`}
              >
                {c ?? "전체"}
              </button>
            ))
          )}
        </div>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto rounded-md border border-border">
          {flat.length === 0 ? (
            <p className="px-3 py-8 text-center text-small text-muted">검색 결과가 없습니다</p>
          ) : (
            groups.map((g) => (
              <div key={g.label} className="mt-3 first:mt-0">
                {/* 분류 그룹 제목 — 왼쪽 정렬, 본문색 굵게 + accent 좌측 막대 + 하단 구분선, 개수는 mono. 2열 grid 밖(전체 폭) */}
                <p className="sticky top-0 z-10 flex items-baseline justify-start gap-2 border-b border-l-4 border-b-border border-l-accent bg-surface-2 px-3 py-2 text-left text-body font-bold text-text">
                  {g.label}
                  <span className="font-mono text-micro font-medium tabular-nums text-muted">{g.items.length}</span>
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2">
                  {g.items.map((it) => {
                    const isActive = flat[active]?.id === it.id;
                    return (
                      <li
                        key={it.id}
                        data-active={isActive}
                        onMouseEnter={() => setActive(flat.findIndex((f) => f.id === it.id))}
                        className={`flex items-center gap-3 border-t border-border px-3 py-2 sm:odd:border-r ${isActive ? "bg-accent-soft" : ""}`}
                      >
                        {/* 썸네일 56px 고정 — 사진 유무와 무관하게 행 높이 일정. next/image 최적화(원본 최대 5MB 리사이즈) */}
                        {it.image ? (
                          <Image src={publicImageUrl(it.image)} alt="" width={56} height={56} sizes="56px" className="h-14 w-14 shrink-0 rounded-sm bg-surface-2 object-cover" />
                        ) : (
                          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-faint">
                            <SpecGroupIcon icon="box" className="h-6 w-6" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-body font-medium text-text">{it.name}</span>
                          {it.model && <span className="block truncate font-mono text-micro text-muted">{it.model}</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelect(it.id)}
                          aria-label={`${it.name} 선택`}
                          className={`min-h-9 shrink-0 rounded-full px-3 text-small font-semibold ${
                            it.id === value ? "bg-accent text-white" : "border border-accent text-accent hover:bg-accent-soft"
                          }`}
                        >
                          {it.id === value ? "선택됨" : "선택"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>
        {!hideClear && (
          <button
            type="button"
            onClick={() => onSelect("")}
            className="min-h-10 shrink-0 self-start rounded-md px-2 text-small text-muted underline hover:text-text"
          >
            {clearLabel}
          </button>
        )}
      </div>
    </div>
  );
}
