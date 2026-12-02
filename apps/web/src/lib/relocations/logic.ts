// 장비 이전 일정 순수 로직(2026-11-19 미팅) — 불러오기 초안 + 대시보드 캘린더 날짜 펼치기.
import { ReleaseOrderDetailsSchema, type ReleaseOrderDetails } from "@jhtechsaas/shared";
import { addDaysKst } from "@/lib/format/kst";
import type { CalendarEvent } from "@/lib/dashboard/v2-logic";

// 이전 일정의 준비사항 = 출고의뢰서 '기본 준비사항 체크'(prep)와 같은 형식.
export type RelocationPrep = ReleaseOrderDetails["prep"];
export type RelocationDetails = { prep: RelocationPrep };

export function emptyRelocationDetails(): RelocationDetails {
  return { prep: ReleaseOrderDetailsSchema.parse({}).prep };
}

// 등록·수정 화면 값(서버 페이지가 초기값을 만들어 클라 폼에 넘긴다 — 그래서 클라 파일이 아닌 여기).
export type RelocationFormValue = {
  company_id: string | null;
  release_order_id: string | null;
  company: string;
  contact_phone: string;
  device_name: string;
  out_address: string;
  in_address: string;
  out_date: string;
  in_date: string;
  memo: string;
  prep: RelocationPrep;
};

export function emptyRelocationForm(today: string): RelocationFormValue {
  return {
    company_id: null,
    release_order_id: null,
    company: "",
    contact_phone: "",
    device_name: "",
    out_address: "",
    in_address: "",
    out_date: today,
    in_date: today,
    memo: "",
    prep: emptyRelocationDetails().prep,
  };
}

export type RelocationPrefill = {
  company: string;
  contact_phone: string;
  device_name: string;
  out_address: string;
  in_address: string;
  release_order_id: string | null;
  details: RelocationDetails;
};

type PrefillInput = {
  company: { name: string; phone: string | null; address: string | null; address_actual1: string | null };
  equipmentLabels: string[];
  releaseOrder: {
    id: string;
    install_address: string | null;
    device_name: string | null;
    contact_phone: string | null;
    details: ReleaseOrderDetails;
  } | null;
};

// 고객 선택 시 초안 — 출고의뢰서가 있으면 그 내용을 우선(설치주소=반출지·장비명·준비사항),
// 없으면 고객 정보(설치주소→본사주소, 보유장비 이름). 반입지(새 주소)는 사람이 입력.
export function buildRelocationPrefill({ company, equipmentLabels, releaseOrder }: PrefillInput): RelocationPrefill {
  const ro = releaseOrder;
  return {
    company: company.name,
    contact_phone: ro?.contact_phone?.trim() || company.phone || "",
    device_name: ro?.device_name?.trim() || equipmentLabels.join(", "),
    out_address: ro?.install_address?.trim() || company.address_actual1?.trim() || company.address?.trim() || "",
    in_address: "",
    release_order_id: ro?.id ?? null,
    details: ro ? { prep: ro.details.prep } : emptyRelocationDetails(),
  };
}

// 캘린더 칩 문구 — 하루짜리는 '이전', 여러 날이면 반출/반입/이전 중.
export function relocationDayLabel(day: string, outDate: string, inDate: string): string {
  if (outDate === inDate) return "이전";
  if (day === outDate) return "반출";
  if (day === inDate) return "반입";
  return "이전 중";
}

type RelocationRow = { id: string; company: string; out_date: string; in_date: string; status: string };

// 반출일~반입일의 매일을 캘린더 칸으로 펼친다([fromKst, toKst) 창 안만). 취소된 이전은 제외.
export function relocationCalendarEvents(rows: RelocationRow[], fromKst: string, toKst: string): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  for (const r of rows) {
    if (r.status === "canceled") continue;
    for (let day = r.out_date; day <= r.in_date; day = addDaysKst(day, 1)) {
      if (day < fromKst || day >= toKst) continue;
      out.push({
        type: "relocation",
        id: `relocation-${r.id}-${day}`,
        title: `${r.company} ${relocationDayLabel(day, r.out_date, r.in_date)}`,
        date: day,
        hm: null,
        href: `/admin/relocations/${r.id}`,
      });
    }
  }
  return out;
}
