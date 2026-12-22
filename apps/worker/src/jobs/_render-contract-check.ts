import { writeFile } from "node:fs/promises";
import { SupplyContractDetailsSchema, type SupplyContractDetails } from "@jhtechsaas/shared";
import { renderContractHtml } from "./contract-html";
import { buildContractPdf } from "./render-contract-pdf";
import { loadContractAssets } from "./contract-pdf";

// 로컬 시각 검증 전용(워커 잡 아님). 샘플 계약서 2건(스토리너스·선명씨앤피) + 큰 금액·최대 입력 케이스를
// 렌더해 OUT_DIR(기본 /tmp)에 저장 → Read 도구로 원본 샘플과 나란히 대조.
const empty = { method: "", amount: null, date: null, note: "" };
const payments = (over: Partial<SupplyContractDetails["payments"]> = {}) => ({
  deposit: empty,
  interim1: empty,
  interim2: empty,
  interim3: empty,
  balance: empty,
  vat: empty,
  ...over,
});

const cases: Record<string, unknown> = {
  // 샘플 1 — 상품공급계약서_㈜스토리너스-260724.pdf
  storyners: {
    buyer: {
      name: "주식회사 스토리너스",
      ceo: "권용현",
      address1: "경기도 성남시 중원구 둔촌대로 546,",
      address2: "유투오코리아 빌딩 3층 (상대원동)",
      bizNo: "3428700206",
      phone: "070-4109-3773",
    },
    amount: { supply: 25_000_000, vat: 2_500_000 },
    items: [
      {
        category: "UV LED 플랫베드 프린터 시스템",
        model: "JU-9060 PLUS",
        qty: "1set",
        details: [
          "RICOH GEN5i 프린트 헤드 2pcs (C,M,Y,K+W)",
          "리니어모터 이송 시스템(자기부상)",
          "충격 방지 센서 장착",
          "정전기 방지 이오나이저 장착",
          "립소프트웨어",
        ],
      },
    ],
    deliveryDate: null,
    payments: payments(),
    specialNotes: ["– RICOH Gen5i 프린트헤드(신 제품) 추가(바니쉬 출력 용)", "– 무상AS 1년 (소모품, 프린트헤드 제외)"],
    staff: { buyer: "", supplier: "" },
    contractDate: "2026-07-24",
  },
  // 샘플 2 — 계약서샘플_커팅기.jpg
  cutter: {
    buyer: {
      name: "(주)선명씨앤피",
      ceo: "이상철",
      address1: "서울특별시 중구 충무로 29, 301호,301-1호,",
      address2: "805호 (초동, 아시아미디어타워)",
      bizNo: "1068662778",
      phone: "02-797-9590",
    },
    amount: { supply: 75_000_000, vat: 7_500_000 },
    items: [
      {
        category: "디지털평판컷팅기",
        model: "멀티컷 JP2516",
        qty: "1set",
        details: ["범용 커팅 툴, 범용 반컷팅(키스 컷) 툴, 전동 진동 툴, V 컷 툴, 크리징툴", "라우터 툴 (아크릴 커팅용)"],
      },
    ],
    deliveryDate: "2026-09-20",
    payments: payments({
      deposit: { method: "", amount: 24_000_000, date: "2026-09-11", note: "" },
      balance: { method: "", amount: 58_500_000, date: "2026-10-13", note: "" },
    }),
    specialNotes: [],
    staff: { buyer: "김담당", supplier: "박기사" },
    contractDate: "2026-09-10",
  },
  // 큰 금액(10억 이상) — 한글 금액·숫자 칸 넘침 확인
  billion: {
    buyer: {
      name: "(주)대한민국대형출력디지털프린팅산업",
      ceo: "남궁선우",
      address1: "경상남도 창원시 성산구 중앙대로 151번길 23-45, 창원산업진흥원",
      address2: "첨단산업기술센터 별관 제2연구동 11층 1103호 (상남동)",
      bizNo: "1234567890",
      phone: "055-1234-5678 / 010-9876-5432",
    },
    amount: { supply: 1_122_334_445, vat: 112_233_445 },
    items: [{ category: "대형 롤투롤 UV 프린터", model: "XTRA 5000 Hybrid", qty: "2set", details: ["설치·교육 포함"] }],
    deliveryDate: "2026-12-31",
    payments: payments({
      deposit: { method: "계좌이체", amount: 370_370_367, date: "2026-12-22", note: "계약 즉시" },
      interim1: { method: "계좌이체", amount: 370_370_367, date: "2027-01-15", note: "설치 완료 후" },
      interim2: { method: "어음(60일)", amount: 381_593_711, date: "2027-02-28", note: "" },
      vat: { method: "계좌이체", amount: 112_233_445, date: "2026-12-31", note: "세금계산서 발행일" },
    }),
    specialNotes: ["무상AS 2년"],
    staff: { buyer: "이운영", supplier: "최전담" },
    contractDate: "2026-12-22",
  },
  // 최대 입력 — 품목 3행·상세 6줄(품목별 분산)·특기사항 3줄·긴 문자열
  max: {
    buyer: {
      name: "주식회사 재현테크놀로지인터내셔널코리아",
      ceo: "황보다은",
      address1: "서울특별시 금천구 가산디지털1로 19 (대륭테크노타운 18차)",
      address2: "1403호~1405호 및 지하 1층 창고 B-12",
      bizNo: "1098765432",
      phone: "02-1234-5678",
    },
    amount: { supply: 1_234_567_890, vat: 123_456_789 },
    items: [
      {
        category: "UV LED 플랫베드 프린터 시스템",
        model: "JU-2513 PLUS Hybrid Edition",
        qty: "1set",
        details: [
          "RICOH GEN6 프린트 헤드 4pcs (C,M,Y,K+W+V)",
          "리니어모터 이송 시스템(자기부상 방식) 및 진공 흡착 테이블 6존 분할",
          "충격 방지 센서 장착",
          "정전기 방지 이오나이저",
        ],
      },
      {
        category: "디지털평판컷팅기",
        model: "멀티컷 JP2516",
        qty: "1set",
        details: ["범용 커팅 툴, 반컷팅 툴, 전동 진동 툴, V 컷 툴, 크리징 툴", "라우터 툴 (아크릴 커팅용)"],
      },
      { category: "공기압축기", model: "저소음 오일리스 컴프레서 5HP", qty: "1set", details: [] },
    ],
    deliveryDate: "2027-03-02",
    payments: payments({
      deposit: { method: "계좌이체", amount: 400_000_000, date: "2027-01-05", note: "계약 시" },
      interim1: { method: "계좌이체", amount: 300_000_000, date: "2027-02-05", note: "선적 시" },
      interim2: { method: "계좌이체", amount: 300_000_000, date: "2027-02-25", note: "입고 시" },
      interim3: { method: "계좌이체", amount: 134_567_890, date: "2027-03-02", note: "설치 완료 시" },
      balance: { method: "계좌이체", amount: 100_000_000, date: "2027-03-09", note: "검수 후 1주" },
      vat: { method: "계좌이체", amount: 123_456_789, date: "2027-03-02", note: "세금계산서 발행일" },
    }),
    specialNotes: [
      "– RICOH Gen6 프린트헤드(신 제품) 추가 장착 (바니쉬 출력 용), 예비 헤드 1개 별도 제공",
      "– 무상AS 1년 (소모품, 프린트헤드 제외), 이후 유상 유지보수 계약 별도 협의",
      "– 설치 장소 전기 공사(삼상 380V) 및 반입 경로 확보는 구매자 부담",
    ],
    staff: { buyer: "홍길동", supplier: "김재현" },
    contractDate: "2027-01-04",
  },
};

async function main() {
  const outDir = process.env.OUT_DIR ?? "/tmp";
  const assets = await loadContractAssets();
  for (const [name, raw] of Object.entries(cases)) {
    // 스키마 검증 통과 데이터만 렌더(잡과 동일 조건).
    const details = SupplyContractDetailsSchema.parse(raw);
    const pdf = await buildContractPdf(renderContractHtml({ details, termsVersion: "2026-01", assets }));
    const out = `${outDir}/contract-${name}.pdf`;
    await writeFile(out, pdf);
    console.log(`wrote ${out} (${pdf.byteLength} bytes)`);
  }
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
