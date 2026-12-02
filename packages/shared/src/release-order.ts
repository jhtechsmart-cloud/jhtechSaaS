// 장비출고의뢰서 details jsonb 스키마 + 프리필 순수 로직. 웹(폼)·서버(RPC 검증)·워커(PDF) 공유.
// 작업 문서라 모든 필드 default → 부분 저장(draft) 허용. device_kind에 따라 printer/cutter 중 하나만 채운다.
import { z } from "zod";

// 종이 양식 고정 체크박스 항목(목업 그대로). 화면 폼·PDF가 공용으로 쓴다(같은 순서·라벨).
export const RELEASE_OPTIONS = {
  // '기타' 선택 시 printer.ripOther 자유입력값을 함께 표기.
  printerRip: ["토파즈", "포토프린트", "오닉스", "기타"],
  printerColors: ["CMYK", "화이트(W)", "바니쉬", "프라이머"],
  cutterTools: ["기본툴", "RCT(로터리)", "POT(공압진동)", "라우터툴", "라우터매트"],
  cutterCamera: ["내장형", "외부 OCC"],
  cutterExtras: ["링블로워", "에어컴프레서", "컨베이어벨트"],
  transport: ["1톤 리프트 화물차", "윙바디", "카고"],
  electrical: ["케이블", "예비 멀티탭 10m", "컴퓨터용 3구+", "차단기"],
  inboundItems: ["도비바퀴", "자키", "침목", "나무", "랩핑테이프", "리프트", "밧줄"],
  // 에어라인(8mm)은 2026-11-19 미팅에서 고정 항목 제외(필요하면 직접 추가). 옛 문서의 체크값은 그대로 출력된다.
  otherPrep: ["회사명판·로고·안전표시"],
} as const;

// 직접 추가 입력을 허용하는 준비사항 박스(2026-11-19 미팅: '전기 관련'·'기타 준비물'만 — 나머지는 고정 항목 유지).
// 직접 추가한 항목은 별도 필드 없이 같은 선택 배열에 저장된다(추가 = 체크된 상태).

// 화면·PDF에 그릴 체크 항목 = 고정 항목 + (고정 항목에 없는 선택값: 직접 추가분·고정에서 빠진 옛 항목) 순서대로, 중복 없이.
export function checkItemsWithExtras(options: readonly string[], selected: readonly string[]): string[] {
  const out: string[] = [...options];
  for (const v of selected) if (!out.includes(v)) out.push(v);
  return out;
}

// 직접 추가 입력 — 앞뒤 공백 제거, 빈 값·이미 있는 항목이면 그대로.
export function addCustomCheckItem(selected: readonly string[], raw: string): string[] {
  const v = raw.trim();
  if (!v || selected.includes(v)) return [...selected];
  return [...selected, v];
}

const PrinterDetail = z.object({
  rip: z.string().default(""), // 제공 RIP(토파즈/포토프린트/오닉스/기타)
  ripOther: z.string().default(""), // rip='기타'일 때 관리자 직접입력값
  headType: z.string().default(""), // 헤드 종류
  headCount: z.string().default(""), // 헤드 수량
  colors: z.array(z.string()).default([]), // 칼라 구성(CMYK/W/바니쉬/프라이머)
  colorsOther: z.string().default(""), // 칼라 구성 직접입력(추가 항목)
  inkType: z.string().default(""),
  inkQty: z.string().default(""),
});

const CutterDetail = z.object({
  tools: z.array(z.string()).default([]), // 제공 툴
  camera: z.array(z.string()).default([]), // 카메라(내장형/외부OCC)
  extras: z.array(z.string()).default([]), // 기타(링블로워/에어컴프레서/컨베이어벨트)
});

const CommonDetail = z.object({
  testMaterial: z.string().default(""),
  otherSupplies: z.string().default(""),
  computerPrep: z.boolean().default(false),
  dobi: z.boolean().default(false),
  disassemble: z.boolean().default(false),
});

const PrepDetail = z.object({
  transport: z.array(z.string()).default([]), // 운송차량
  inboundItems: z.array(z.string()).default([]), // 입고 준비물
  electrical: z.array(z.string()).default([]), // 전기 사전준비
  otherPrep: z.array(z.string()).default([]), // 기타 준비물
  // 박스별 특이사항(관리자 자유입력) — 폼 각 박스 하단 한 줄, PDF는 값 있을 때만 체크칩 아래 출력.
  transportNote: z.string().max(500).default(""),
  electricalNote: z.string().max(500).default(""),
  inboundNote: z.string().max(500).default(""),
  otherPrepNote: z.string().max(500).default(""),
});

const InstallToggle = z.object({
  install: z.boolean().default(false),
  note: z.string().default(""),
});

const SiteDetail = z.object({
  inboundPlan: z.string().default(""), // 장비 입고계획
  doorType: z.string().default(""), // 출입문(도어/창문)
  doorSize: z.string().default(""),
  power: z.string().default(""),
  parking: z.string().default(""),
  // 함수형 default → 중첩 기본값(install/note)까지 채워진다(Zod는 리터럴 default를 재파싱하지 않음).
  // 링블로워 설치는 2026-11-19 미팅에서 폼에서 제거(장비와 함께 들어감). 옛 문서 표시용으로 필드만 유지.
  blower: InstallToggle.default(() => InstallToggle.parse({})),
  compressor: InstallToggle.default(() => InstallToggle.parse({})),
  dryer: InstallToggle.default(() => InstallToggle.parse({})), // 건조기(에어드라이어) 설치 — 컴프레서 옆

});

export const ReleaseOrderDetailsSchema = z.object({
  printer: PrinterDetail.nullable().default(null),
  cutter: CutterDetail.nullable().default(null),
  common: CommonDetail.default(() => CommonDetail.parse({})),
  prep: PrepDetail.default(() => PrepDetail.parse({})),
  site: SiteDetail.default(() => SiteDetail.parse({})),
  // 메모/특이사항 — 출고의뢰서 PDF 하단에 인쇄(현장 전달용 자유 메모).
  memo: z.string().max(2000).default(""),
});

export type ReleaseOrderDetails = z.infer<typeof ReleaseOrderDetailsSchema>;

// 설치설문 값 → 사람이 읽는 표기.
const POWER_LABEL: Record<string, string> = { single_220: "단상 220V", triple_380: "삼상 380V" };
const BUILDING_LABEL: Record<string, string> = { factory: "공장", store: "매장", office: "사무실", etc: "기타" };
const LOCATION_LABEL: Record<string, string> = { basement: "지하", ground: "지상", upper: "상층" };

type PrefillInput = {
  application: {
    company?: string | null;
    phone?: string | null;
    address?: string | null;
    fields?: { install_survey?: Record<string, unknown> } | null;
  };
  // 연결 고객 주소(본사·설치) — 있으면 프리필 우선. 없으면 의뢰 주소 폴백.
  company?: { address?: string | null; address_actual1?: string | null } | null;
  quote: { items?: unknown; delivery_date?: string | null; delivery_time?: string | null } | null;
  deviceKind: "printer" | "cutter" | null;
};

export type ReleaseOrderPrefill = {
  device_kind: "printer" | "cutter";
  company: string;
  contact_phone: string;
  hq_address: string; // 본사주소(신규)
  install_address: string; // 설치주소
  install_at: string | null;
  device_name: string;
  details: ReleaseOrderDetails;
};

// 의뢰·견적·설치설문 → 출고의뢰서 초안. 빈 입력도 안전(빈 기본값).
export function buildReleaseOrderPrefill(input: PrefillInput): ReleaseOrderPrefill {
  const { application, quote, deviceKind } = input;
  const survey = (application.fields?.install_survey ?? {}) as Record<string, unknown>;

  const items = Array.isArray(quote?.items) ? (quote!.items as { name?: unknown }[]) : [];
  const deviceName = typeof items[0]?.name === "string" ? items[0].name : "";

  // 납품일정(date+time) → KST 타임스탬프. 시간 없으면 자정. 날짜 없으면 null.
  const date = quote?.delivery_date ?? null;
  const time = quote?.delivery_time ?? null;
  const install_at = date ? `${date}T${(time ?? "00:00:00").slice(0, 8).padEnd(8, ":00")}+09:00` : null;

  const power = typeof survey.power === "string" ? (POWER_LABEL[survey.power] ?? "") : "";
  const building = typeof survey.building_type === "string" ? (BUILDING_LABEL[survey.building_type] ?? "") : "";
  const loc = typeof survey.location === "string" ? (LOCATION_LABEL[survey.location] ?? "") : "";
  const hasElevator = survey.elevator === "have";
  const inboundPlan = [loc && `${loc} 설치`, hasElevator ? "엘리베이터 있음" : loc ? "엘리베이터 없음" : ""]
    .filter(Boolean)
    .join(" · ");

  const details = ReleaseOrderDetailsSchema.parse({
    printer: null,
    cutter: null,
    site: {
      inboundPlan,
      power,
      parking: building,
    },
    prep: {
      // 전기는 케이블 기본 + 전력 종류 메모 성격으로 케이블만 체크(나머지는 담당자 입력).
      electrical: ["케이블"],
    },
  });

  // 주소 프리필: 연결 고객 우선, 없으면 의뢰주소 폴백
  const appAddr = input.application.address ?? "";
  const hq_address = (input.company?.address ?? "") || appAddr;
  // 설치주소: 고객 설치주소(있고 공백 아님) → 고객 본사주소 → 의뢰주소
  const install_address = (input.company?.address_actual1?.trim() ?? "") || hq_address;

  return {
    device_kind: deviceKind ?? "printer",
    company: application.company ?? "",
    contact_phone: application.phone ?? "",
    hq_address,
    install_address,
    install_at,
    device_name: deviceName,
    details,
  };
}
