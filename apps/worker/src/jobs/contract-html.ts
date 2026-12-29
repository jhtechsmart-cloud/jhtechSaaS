import {
  CONTRACT_BANK_LINE,
  CONTRACT_SUPPLIER,
  PAYMENT_KEYS,
  PAYMENT_LABELS,
  contractTotals,
  getContractTerms,
  type PaymentKey,
  type SupplyContractDetails,
} from "@jhtechsaas/shared";

// 상품공급계약서 PDF용 HTML 조립(순수 함수). 재현테크 종이 양식(상품공급계약서-2026.pdf)을
// 그대로 재현한다: 테두리·제목 장식·하단 로고는 양식에서 추출한 이미지, 표·문구는 HTML.
// 모든 블록은 양식 실측 좌표(mm)에 절대 배치 → 입력이 길어도 1쪽이 밀리지 않는다(길면 글자 축소).
// Railway(Linux) 크롬엔 시스템폰트가 0이라 본문 NotoSansKR·제목 Noto Serif KR을 base64로 임베드(필수).

export type ContractHtmlData = {
  details: SupplyContractDetails;
  termsVersion: string;
  assets: { font: string; titleFont: string; border: string; ornament: string; footerLogo: string };
};

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

// 양식 표기 대금 구분 라벨(자간 띄움 포함). 키·순서는 shared PAYMENT_KEYS, 중도금은 PAYMENT_LABELS 그대로.
const FORM_PAYMENT_LABEL: Record<PaymentKey, string> = {
  deposit: "계 약 금",
  interim1: PAYMENT_LABELS.interim1,
  interim2: PAYMENT_LABELS.interim2,
  interim3: PAYMENT_LABELS.interim3,
  balance: "잔 금",
  vat: "V . A . T",
};

const PT_TO_MM = 0.3528;

// 글자 폭 추정(em) — 한글·한자 1em, 영숫자 약 0.6em, 공백 0.3em. 칸 맞춤 글자 크기 계산용.
function emWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (ch === " ") w += 0.3;
    else if (c >= 0x1100) w += 1;
    else if (/[A-Z0-9₩]/.test(ch)) w += 0.62;
    else w += 0.52;
  }
  return w;
}

// 한 줄에 들어가는 글자 크기(pt) — maxPt를 넘지 않고 widthMm 안에 맞춘다.
function fitPt(text: string, widthMm: number, maxPt: number, minPt = 5): number {
  const w = emWidth(text);
  if (w === 0) return maxPt;
  const pt = widthMm / (w * PT_TO_MM);
  return Math.max(minPt, Math.min(maxPt, Math.floor(pt * 10) / 10));
}

// 맞춘 크기로 한 줄 출력(줄바꿈 금지).
const fit = (text: string, widthMm: number, maxPt: number): string =>
  text ? `<span class="nw" style="font-size:${fitPt(text, widthMm, maxPt)}pt">${esc(text)}</span>` : "";

// 긴 값(10억 이상 한글 금액 등) — 글자를 minPt 아래로 줄이지 않고 가로로만 눌러 칸에 맞춘다.
function condensed(text: string, widthMm: number, maxPt: number, minPt: number): string {
  const pt = fitPt(text, widthMm, maxPt, 1);
  if (pt >= minPt) return fit(text, widthMm, maxPt);
  const ratio = pt / minPt;
  // 안쪽 상자는 눌리기 전 폭(W/ratio)으로 배치하고 왼쪽 기준으로 눌러, 바깥 W 안에 그려지게 한다.
  return `<span class="cond" style="width:${widthMm}mm"><span class="nw" style="font-size:${minPt}pt;width:${(widthMm / ratio).toFixed(2)}mm;transform:scaleX(${ratio.toFixed(3)})">${esc(text)}</span></span>`;
}

const won = (n: number | null): string => (n == null ? "" : n.toLocaleString("en-US"));

function ymd(date: string | null): { y: string; m: string; d: string } | null {
  if (!date) return null;
  const [y, m, d] = date.split("-");
  return { y, m: String(Number(m)), d: String(Number(d)) };
}

// 사업자등록번호 10자리 → 000-00-00000.
const bizNo = (v: string): string => (v.length === 10 ? `${v.slice(0, 3)}-${v.slice(3, 5)}-${v.slice(5)}` : v);

// 상세내역 2열 배치 — 연속한 두 줄이 모두 18자 이하면 한 행에 2열, 아니면 한 줄 단독.
export function pairDetailLines(lines: string[]): string[][] {
  const rows: string[][] = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i];
    const b = lines[i + 1];
    if (b !== undefined && a.length <= 18 && b.length <= 18) {
      rows.push([a, b]);
      i++;
    } else rows.push([a]);
  }
  return rows;
}

// ── 1쪽 블록 ──────────────────────────────────────────────

// 날짜 칸(년·월·일 고정 자리). 빈 날짜: 대금표는 '20 년 월 일', 그 밖은 '년 월 일' 틀만.
function dateSpans(date: string | null, emptyYear: string): string {
  const v = ymd(date);
  return `<span class="dy">${v ? v.y : emptyYear}</span><span class="du">년</span><span class="dm">${v ? v.m : ""}</span><span class="du">월</span><span class="dd">${v ? v.d : ""}</span><span class="du">일</span>`;
}

function buyerTable(d: SupplyContractDetails): string {
  const b = d.buyer;
  return `
  <table class="t1 abs" style="left:14.5mm;top:68.2mm;width:180.1mm">
    <colgroup><col style="width:24.1mm"><col style="width:80.7mm"><col style="width:23.6mm"><col></colgroup>
    <tr><th><span class="jl">상 호</span></th><td>${fit(b.name, 77, 12)}</td><th><span class="jl">성 명</span></th><td>${fit(b.ceo, 48, 12)}</td></tr>
    <tr><th rowspan="2"><span class="jl">주 소</span></th><td class="dot">${fit(b.address1, 77, 11)}</td><th class="small">사업자등록번호</th><td>${fit(bizNo(b.bizNo), 48, 12)}</td></tr>
    <tr><td>${fit(b.address2, 77, 11)}</td><th><span class="jl">연 락 처</span></th><td>${fit(b.phone, 48, 12)}</td></tr>
  </table>`;
}

function amountTable(d: SupplyContractDetails): string {
  const t = contractTotals(d.amount);
  const bracket = (n: number, w: number) =>
    `<span class="br"><span>[</span><span class="won">₩</span><span class="num">${fit(won(n), w, 13)}</span><span>]</span></span>`;
  return `
  <table class="t2 abs" style="left:14.5mm;top:97.5mm;width:180.1mm">
    <colgroup><col style="width:51.9mm"><col style="width:15.1mm"><col style="width:52mm"><col style="width:15.1mm"><col></colgroup>
    <tr>
      <th rowspan="2" class="big"><span class="jl wide">계 약 금 액</span></th>
      <th>총액</th>
      <td class="kor"><span class="br"><span class="il">일금 [</span><span class="num c">${condensed(t.totalKorean, 36, 12, 9)}</span><span>]</span></span></td>
      <td class="nol wonj">원정</td>
      <td class="nol">${bracket(t.total, 33)}</td>
    </tr>
    <tr>
      <th>금액</th>
      <td>${bracket(t.supply, 38)}</td>
      <td class="vat">V.A.T</td>
      <td>${bracket(t.vat, 33)}</td>
    </tr>
  </table>`;
}

// 품목 칸 크기 계산 — 본문 높이(26.1mm)에 넘치면 글자를 일괄 축소한다.
const ITEM_BODY_MM = 26.1;
const DETAIL_SINGLE_MM = 96;
const DETAIL_PAIR_MM = 46;
const CAT_LH = 1.3; // 분류 줄 높이(배)
const MODEL_LH = 1.2; // 모델명 줄 높이(배)
const DETAIL_LH = 1.38; // 상세 줄 높이(배)
const CELL_PAD_MM = 1.4; // 칸 위아래 여백 합

function itemsTable(d: SupplyContractDetails): string {
  const items = d.items;
  const n = items.length;
  const catPt = [10, 9, 8][n - 1];
  const modelPt = [17, 13, 11][n - 1];
  const detPt = 9.5;
  const groups = items.map((it) => pairDetailLines(it.details));
  // 상세가 한 품목에만 있고 품목이 여럿이면(견적 옵션 = 견적 전체) 상세 칸을 세로로 합친다.
  const merged = n > 1 && groups.filter((g) => g.length > 0).length === 1;
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
  // 배율 s에서 필요한 본문 높이(mm). 줄 수 = 2열 행 1 + 긴 단독 줄은 접힘(최대 2줄) 추정 — 글자가 작아지면 접힘도 준다.
  const neededAt = (s: number): number => {
    const rowsOf = (g: string[][]) =>
      g.reduce(
        (acc, r) =>
          acc + (r.length === 2 ? 1 : Math.min(2, Math.ceil((emWidth(r[0]) * detPt * s * PT_TO_MM) / DETAIL_SINGLE_MM))),
        0,
      );
    const blockMm = items.map((it) => ((it.category ? catPt * CAT_LH : 0) + modelPt * MODEL_LH) * s * PT_TO_MM + CELL_PAD_MM);
    const detMm = groups.map((g) => {
      const r = rowsOf(g);
      return r > 0 ? r * detPt * DETAIL_LH * s * PT_TO_MM + CELL_PAD_MM : 0;
    });
    return merged ? Math.max(sum(blockMm), sum(detMm)) : sum(items.map((_, i) => Math.max(blockMm[i], detMm[i])));
  };
  // 들어가는 최대 배율(1 이하)을 이분 탐색.
  let scale = 1;
  if (neededAt(1) > ITEM_BODY_MM - 0.6) {
    let lo = 0.4;
    let hi = 1;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (neededAt(mid) <= ITEM_BODY_MM - 0.6) lo = mid;
      else hi = mid;
    }
    scale = lo;
  }

  const detailCell = (g: string[][], rowspan = 1) => {
    const lines = g
      .map((r) =>
        r.length === 2
          ? `<div class="dr pair">${r.map((t) => `<span class="dl" style="font-size:${fitPt(`–  ${t}`, DETAIL_PAIR_MM, detPt * scale)}pt">–&nbsp;&nbsp;${esc(t)}</span>`).join("")}</div>`
          : `<div class="dr"><span class="dl wrap" style="font-size:${(detPt * scale).toFixed(1)}pt">–&nbsp;&nbsp;${esc(r[0])}</span></div>`,
      )
      .join("");
    return `<td class="det"${rowspan > 1 ? ` rowspan="${rowspan}"` : ""}>${lines}</td>`;
  };

  const mergedGroup = merged ? groups.find((g) => g.length > 0) ?? [] : [];
  const rows = items
    .map((it, i) => {
      // 글자 크기는 줄 상자(div)에 직접 — 부모 기본 글꼴의 줄 높이(strut)가 끼어 칸이 늘어나지 않게.
      const line = (cls: string, text: string, pt: number) =>
        text ? `<div class="${cls}" style="font-size:${fitPt(text, 58, pt)}pt">${esc(text)}</div>` : "";
      const model = line("cat", it.category, catPt * scale) + line("model", it.model, modelPt * scale);
      const det = merged ? (i === 0 ? detailCell(mergedGroup, n) : "") : detailCell(groups[i]);
      return `<tr><td class="item">${model}</td><td class="qty">${fit(it.qty, 13, 10)}</td>${det}</tr>`;
    })
    .join("");

  const delivery = dateSpans(d.deliveryDate, "");
  return `
  <table class="t3 abs" style="left:14.5mm;top:112.9mm;width:180.1mm">
    <colgroup><col style="width:62.5mm"><col style="width:15.5mm"><col></colgroup>
    <tr class="hd"><th>품&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;목</th><th>수 량</th><th>상 세 내 역</th></tr>
  </table>
  <div class="abs itembody" style="left:14.5mm;top:119.4mm;width:180.1mm;height:${ITEM_BODY_MM}mm">
    <table class="t3 body">
      <colgroup><col style="width:62.5mm"><col style="width:15.5mm"><col></colgroup>
      ${rows}
    </table>
  </div>
  <table class="t3 abs" style="left:14.5mm;top:146.7mm;width:180.1mm">
    <colgroup><col style="width:62.2mm"><col></colgroup>
    <tr class="dl1"><th class="spaced">납 품 예 정 일</th><td class="date ${d.deliveryDate ? "" : "blank"}">${delivery}</td></tr>
  </table>`;
}

// 대금표 빈 칸 사선 — 지급방식·금액이 둘 다 빈 행을 연속 구간으로 묶는다([시작, 끝] 행 인덱스, PAYMENT_KEYS 순서).
// 샘플(손으로 그은 사선)처럼 연속 빈 행은 사선 1줄로 긋기 위함. 일자·비고는 판단에 쓰지 않는다.
export function emptyPaymentRuns(payments: SupplyContractDetails["payments"]): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  PAYMENT_KEYS.forEach((k, i) => {
    const p = payments[k];
    if (p.method.trim() !== "" || p.amount !== null) return;
    const last = runs[runs.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  });
  return runs;
}

// 대금표 기하(mm) — 표 위치·열 너비·행 높이는 아래 paymentTable 마크업·CSS(.t4)와 같은 값이어야 한다.
const PAY_TABLE = { left: 14.5, top: 166.5, labelCol: 19.5, methodCol: 32.2, amountCol: 43.3, headRow: 6.7, row: 5.92 };

// 빈 구간마다 지급방식+금액 두 칸에 걸쳐 왼쪽 아래 → 오른쪽 위 사선 1줄(SVG 겹침).
function paymentSlashes(d: SupplyContractDetails): string {
  const g = PAY_TABLE;
  const w = g.methodCol + g.amountCol;
  return emptyPaymentRuns(d.payments)
    .map(([s, e]) => {
      const h = (e - s + 1) * g.row;
      const top = g.top + g.headRow + s * g.row;
      return `<svg class="pay-slash" style="left:${g.left + g.labelCol}mm;top:${top}mm;width:${w}mm;height:${h}mm" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" y1="${h}" x2="${w}" y2="0" /></svg>`;
    })
    .join("");
}

function paymentTable(d: SupplyContractDetails): string {
  const rows = PAYMENT_KEYS.map((k) => {
    const p = d.payments[k];
    const label = FORM_PAYMENT_LABEL[k];
    const labelHtml = label.includes(" ") ? `<span class="jl">${esc(label)}</span>` : esc(label);
    return `<tr><th class="lbl">${labelHtml}</th><td>${fit(p.method, 30, 10)}</td><td class="amt">${fit(won(p.amount), 40, 11.5)}</td><td class="pdate">${dateSpans(p.date, "20&nbsp;")}</td><td>${fit(p.note, 47, 10)}</td></tr>`;
  }).join("");
  return `
  <table class="t4 abs" style="left:14.5mm;top:166.5mm;width:180.1mm">
    <colgroup><col style="width:19.5mm"><col style="width:32.2mm"><col style="width:43.3mm"><col style="width:36mm"><col></colgroup>
    <tr class="hd"><th>구&nbsp;&nbsp;&nbsp;&nbsp;분</th><th>지 급 방 식</th><th>금&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;액</th><th>지 급 일 자</th><th>비&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;고</th></tr>
    ${rows}
  </table>
  ${paymentSlashes(d)}`;
}

function notesTable(d: SupplyContractDetails): string {
  const lines = [0, 1, 2].map((i) => `<div class="nl">${fit(d.specialNotes[i] ?? "", 155, 10)}</div>`).join("");
  return `
  <table class="t5 abs" style="left:14.5mm;top:209.3mm;width:180.1mm;height:20.3mm">
    <colgroup><col style="width:19.5mm"><col></colgroup>
    <tr><th>특기사항</th><td class="notes">${lines}</td></tr>
  </table>`;
}

// 구매자 대표 성명 — 양식처럼 글자 사이를 넓게(짧은 이름), 길면 칸에 맞춰 축소.
function buyerRepName(name: string): string {
  if (!name) return "";
  const n = [...name].length;
  const spacing = n <= 4 ? 2.4 : n <= 6 ? 1 : 0;
  const width = 32 - spacing * n;
  return `<span class="rn" style="letter-spacing:${spacing}mm;font-size:${fitPt(name, width, 18)}pt">${esc(name)}</span>`;
}

function signBlocks(d: SupplyContractDetails): string {
  const b = d.buyer;
  const c = ymd(d.contractDate);
  const [supName, supAddr1, supAddr2, supRep, supSeal] = CONTRACT_SUPPLIER.lines;
  const sp = supRep.indexOf(" ");
  const repTitle = supRep.slice(0, sp);
  const repName = supRep.slice(sp + 1);
  return `
  <div class="abs cdate" style="left:60mm;top:233.8mm;width:90mm">
    <span class="cy">${c ? c.y : ""}</span><span class="cu">년</span><span class="cm">${c ? c.m : ""}</span><span class="cu">월</span><span class="cd">${c ? c.d : ""}</span><span class="cu">일</span>
  </div>
  <div class="abs hdr" style="left:14.5mm;top:247.2mm">● 구매자 [갑]</div>
  <div class="abs hdr" style="left:109.2mm;top:247.2mm">● 공급자 [을]</div>

  <div class="abs bname" style="left:24.5mm;top:253.6mm;width:72mm">${fit(b.name, 72, 15)}</div>
  <div class="abs baddr" style="left:25mm;top:262mm;width:74mm"><div>${fit(b.address1, 74, 8.5)}</div><div>${fit(b.address2, 74, 8.5)}</div></div>
  <div class="abs brep" style="left:25.5mm;top:271.2mm;width:49mm">
    <span class="rt">대&nbsp;&nbsp;&nbsp;표</span>${buyerRepName(b.ceo)}
  </div>
  <div class="abs seal" style="left:75.5mm;top:273.6mm">${esc(supSeal)}</div>

  <div class="abs sname" style="left:124.4mm;top:254.6mm;width:53.8mm">${esc(supName)}</div>
  <div class="abs saddr" style="left:124.4mm;top:263.1mm;width:54mm">${esc(supAddr1)}</div>
  <div class="abs saddr" style="left:124.4mm;top:266.5mm;width:54mm">${esc(supAddr2)}</div>
  <div class="abs srt" style="left:124.6mm;top:273.6mm;width:21.6mm">${esc(repTitle)}</div>
  <div class="abs srn" style="left:151.4mm;top:271.6mm;width:28mm">${esc(repName)}</div>
  <div class="abs seal" style="left:183.2mm;top:273.6mm">${esc(supSeal)}</div>`;
}

function page1(data: ContractHtmlData): string {
  const d = data.details;
  return `
<div class="page p1">
  <img class="border" src="${data.assets.border}">
  <img class="abs" src="${data.assets.ornament}" style="left:75mm;top:21.8mm;width:60mm;height:10.3mm">
  <div class="abs title" style="left:0;top:32.4mm;width:210mm">상품 공급 계약서</div>
  <div class="abs introname" style="left:16.5mm;top:47.4mm;width:51mm">${fit(d.buyer.name, 50, 11.5)}</div>
  <div class="abs jx intro" style="left:68.1mm;top:49.6mm;width:118mm">(이하 “갑” 이라 칭함)와 ㈜재현테크(이하 “을” 이라 칭함)는 상호신뢰를 바탕으로</div>
  <div class="abs jx intro" style="left:25.5mm;top:54.6mm;width:156.5mm">계약 대상품(이하 “상품” 이라 칭함)의 판매계약에 관한 전반적인 사항을 아래와 같이 체결한다.</div>
  <div class="abs art" style="left:14.8mm;top:63.4mm">제1조(계약자)</div>
  ${buyerTable(d)}
  <div class="abs art" style="left:14.8mm;top:92.1mm">제2조(계약 대상품 및 계약 금액)</div>
  <div class="abs unit" style="right:15.6mm;top:93.9mm">[ 단위, 원 ]</div>
  ${amountTable(d)}
  ${itemsTable(d)}
  <div class="abs art" style="left:14.8mm;top:157.5mm">제3조(상품 대금의 지급)</div>
  <div class="abs sub" style="left:14.8mm;top:162.2mm">상기 계약금액은 하기와 같이 정해진 일자에 “을”에게 대금을 지급한다.</div>
  <div class="abs unit" style="right:15.6mm;top:162.4mm">[ 단위, 원 ]</div>
  ${paymentTable(d)}
  ${notesTable(d)}
  ${signBlocks(d)}
  <img class="abs" src="${data.assets.footerLogo}" style="left:85.5mm;top:283.6mm;width:40mm;height:9mm">
</div>`;
}

// ── 2쪽 약관 ──────────────────────────────────────────────

// 약관 문단 — "1." 번호·"가." 호 단위로 내어쓰기. 제6조 전담 직원 줄은 입력한 이름을 점선 위에.
function paragraph(p: string, staff: SupplyContractDetails["staff"]): string {
  if (p.startsWith("“갑” :")) {
    const slot = (name: string) => `<span class="staff">${esc(name)}</span>`;
    return `<p class="pa staffline">“갑” : ${slot(staff.buyer)}<span class="gap"></span>“을” : ${slot(staff.supplier)}</p>`;
  }
  if (/^\d+\.\s/.test(p)) return `<p class="pa l1">${esc(p)}</p>`;
  if (/^[가-힣]\.\s/.test(p)) return `<p class="pa l2">${esc(p)}</p>`;
  return `<p class="pa l0">${esc(p)}</p>`;
}

function page2(data: ContractHtmlData): string {
  const terms = getContractTerms(data.termsVersion);
  const staff = data.details.staff;
  const art = (a: { title: string; paragraphs: string[] }) =>
    `<div class="article"><h3>${esc(a.title)}</h3>${a.paragraphs.map((p) => paragraph(p, staff)).join("")}</div>`;
  // 양식처럼 앞 절반(제4~8조)은 왼쪽, 나머지와 맺음말은 오른쪽 단.
  const half = Math.floor(terms.articles.length / 2);
  const left = terms.articles.slice(0, half).map(art).join("");
  const right = terms.articles.slice(half).map(art).join("");
  return `
<div class="page p2">
  <img class="border" src="${data.assets.border}">
  <div class="abs terms" style="left:14.3mm;top:25.6mm;width:88mm;height:240mm">${left}</div>
  <div class="abs terms" style="left:110.8mm;top:25.6mm;width:85mm;height:240mm">${right}<p class="closing">${esc(terms.closing)}</p></div>
  <div class="abs bank" style="left:20mm;top:272mm;width:170mm">${esc(CONTRACT_BANK_LINE)}</div>
  <img class="abs" src="${data.assets.footerLogo}" style="left:85.5mm;top:283.6mm;width:40mm;height:9mm">
</div>`;
}

function css(a: ContractHtmlData["assets"]): string {
  return `
@font-face { font-family: 'KR'; src: url(${a.font}) format('opentype'); }
@font-face { font-family: 'KRSerif'; src: url(${a.titleFont}) format('opentype'); font-weight: 700; }
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { font-family: 'KR', sans-serif; font-size: 9pt; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; height: 297mm; position: relative; overflow: hidden; }
.p1 { page-break-after: always; break-after: page; }
.border { position: absolute; left: 0; top: 0; width: 210mm; height: 297mm; }
.abs { position: absolute; }
.nw { white-space: nowrap; }
.cond { display: inline-block; white-space: nowrap; overflow: visible; }
.cond > span { display: inline-block; text-align: center; transform-origin: left center; }
.jx { text-align: justify; text-align-last: justify; white-space: nowrap; }
.title { text-align: center; font-family: 'KRSerif', serif; font-weight: 700; font-size: 9.3mm; line-height: 12mm; word-spacing: 1.8mm; letter-spacing: 0.2mm; }
.introname { text-align: center; height: 5.5mm; line-height: 5mm; border-bottom: 0.25mm dotted #444; }
.intro { font-size: 10pt; line-height: 5mm; }
.art { font-size: 9pt; line-height: 4mm; }
.sub { font-size: 7.6pt; line-height: 4mm; }
.unit { font-size: 7.2pt; line-height: 4mm; }
table { border-collapse: collapse; table-layout: fixed; }
td, th { border: 0.3mm solid #222; padding: 0 2.2mm; vertical-align: middle; overflow: hidden; white-space: nowrap; line-height: 1.15; }
th { font-weight: 700; font-size: 9.5pt; text-align: center; }
.jl { display: block; text-align: justify; text-align-last: justify; padding: 0 1.2mm; }
.jl.wide { padding: 0 9mm; }
.t1 tr { height: 7.07mm; }
.t1 th.small { font-size: 7.8pt; padding: 0 1.2mm; }
.t1 td { font-size: 12pt; }
.t1 td.dot { border-bottom: 0.3mm dotted #666; }
.t2 tr { height: 7.3mm; }
.t2 th.big { font-size: 10.5pt; }
.t2 td { padding: 0 1.5mm; }
.t2 td.nol { border-left: none; }
.t2 td.kor { border-right: none; }
.t2 td.wonj, .t2 td.vat { font-size: 9pt; text-align: center; padding: 0; }
.t2 td.vat { font-size: 9.5pt; }
.br { display: flex; align-items: center; gap: 1.2mm; font-size: 10pt; }
.br .il { font-size: 9pt; }
.br .won { padding-left: 0.8mm; }
.br .num { flex: 1; text-align: right; padding-right: 2.5mm; overflow: hidden; }
.br .num.c { text-align: center; padding-right: 0; }
.t3 tr.hd { height: 6.5mm; }
.t3 tr.hd th { font-size: 9.5pt; }
.itembody { border: 0.3mm solid #222; border-top: none; }
.t3.body { width: 100%; height: 100%; }
.t3.body td { border-top: none; }
.t3.body tr:first-child td { border-top: none; }
.t3.body tr td:first-child { border-left: none; }
.t3.body tr td:last-child, .t3.body td.det { border-right: none; }
.t3.body tr:last-child td, .t3.body td.det[rowspan] { border-bottom: none; }
.t3.body tr + tr td { border-top: 0.3mm solid #222; }
.t3 td.item { text-align: center; padding: 0.7mm 1.5mm; }
.t3 td.item .cat { line-height: 1.3; white-space: nowrap; }
.t3 td.item .model { line-height: 1.2; white-space: nowrap; }
.t3 td.det { font-size: 0; }
.t3 td.qty { text-align: center; padding: 0; }
.t3 td.det { padding: 0.7mm 3mm 0.7mm 4mm; white-space: normal; }
.dr { display: flex; line-height: 1.38; }
.dr .dl { display: block; flex: 1; white-space: nowrap; }
.dr .dl.wrap { white-space: normal; padding-left: 4mm; text-indent: -4mm; word-break: keep-all; overflow-wrap: anywhere; }
.dr.pair .dl { flex: 0 0 50%; }
.t3 tr.dl1 { height: 7.5mm; }
.t3 th.spaced { font-size: 9.5pt; letter-spacing: 0.3mm; }
.date { font-size: 12pt; }
.date span { display: inline-block; text-align: center; }
.date .dy { width: 46mm; text-align: right; padding-right: 2mm; }
.date .dm, .date .dd { width: 12mm; }
.date .du { font-size: 10pt; font-weight: 700; }
.t4 tr { height: 5.92mm; }
.t4 tr.hd { height: 6.7mm; }
.t4 tr.hd th { font-size: 9.5pt; }
.t4 th.lbl { font-weight: 400; font-size: 9pt; padding: 0 2.6mm; }
.t4 td { font-size: 10pt; }
.t4 td.amt { text-align: right; padding-right: 1.6mm; }
.t4 td.pdate { padding: 0 0 0 3.5mm; font-size: 8pt; }
.pay-slash { position: absolute; overflow: visible; pointer-events: none; }
.pay-slash line { stroke: #000; stroke-width: 1px; vector-effect: non-scaling-stroke; }
.pdate span { display: inline-block; text-align: center; }
.pdate .dy { width: 7.5mm; text-align: left; font-size: 9pt; }
.pdate .du { width: 4.6mm; }
.pdate .dm, .pdate .dd { width: 4.2mm; font-size: 9pt; }
.t5 th { font-size: 9.5pt; }
.t5 td.notes { padding: 0.4mm 1.6mm 0 1.6mm; vertical-align: top; }
.nl { height: 5.05mm; line-height: 4.9mm; border-bottom: 0.25mm dotted #666; padding-left: 1mm; }
.cdate { text-align: center; font-size: 14pt; line-height: 7mm; white-space: nowrap; }
.cdate span { display: inline-block; }
.cdate .cu { font-size: 12.5pt; font-weight: 700; }
.cdate .cy { width: 16mm; text-align: right; padding-right: 1.6mm; }
.cdate .cm, .cdate .cd { width: 13mm; text-align: center; }
.hdr { font-size: 9.5pt; line-height: 4.5mm; }
.bname { font-weight: 700; line-height: 7mm; letter-spacing: 0.4mm; }
.baddr { font-size: 8.5pt; line-height: 3.5mm; }
.brep { display: flex; align-items: center; height: 9mm; font-weight: 700; }
.brep .rt { font-size: 12pt; width: 15mm; }
.brep .rn { flex: 1; text-align: center; white-space: nowrap; }
.seal { font-size: 11pt; line-height: 5mm; letter-spacing: 1.4mm; }
.sname { font-size: 15pt; font-weight: 700; line-height: 6.4mm; letter-spacing: 3.5mm; white-space: nowrap; }
.saddr { font-size: 9.2pt; line-height: 3.4mm; letter-spacing: 0.78mm; white-space: nowrap; }
.srt { font-size: 11.5pt; font-weight: 700; line-height: 5mm; letter-spacing: 2.2mm; white-space: nowrap; }
.srn { font-size: 21pt; font-weight: 700; line-height: 9mm; letter-spacing: 3mm; white-space: nowrap; }
.terms { font-size: 8.4pt; line-height: 1.62; }
.terms .article { margin-bottom: 4.1mm; }
.terms h3 { font-size: 8.9pt; font-weight: 400; margin-bottom: 1.6mm; }
.terms .pa { white-space: pre-wrap; text-align: justify; word-break: keep-all; overflow-wrap: anywhere; }
.terms .l1 { padding-left: 6mm; text-indent: -3.6mm; }
.terms .l2 { padding-left: 10.4mm; text-indent: -4.2mm; }
.terms .l0 { padding-left: 2.6mm; }
.terms .staffline { padding-left: 6mm; margin: 1mm 0 1.4mm; white-space: nowrap; }
.terms .staff { display: inline-block; width: 30mm; border-bottom: 0.25mm dotted #444; text-align: center; vertical-align: bottom; }
.terms .gap { display: inline-block; width: 4mm; }
.terms .closing { margin-top: 6mm; font-size: 9pt; text-align: center; padding: 0 2mm; line-height: 1.6; white-space: pre-wrap; }
.bank { font-size: 10pt; text-align: center; letter-spacing: 0.25mm; white-space: pre-wrap; }
`;
}

export function renderContractHtml(data: ContractHtmlData): string {
  // 약관을 먼저 조회 — 모르는 버전이면 렌더 전에 throw(다른 약관으로 조용히 찍지 않는다).
  getContractTerms(data.termsVersion);
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>상품 공급 계약서</title>
<style>${css(data.assets)}</style></head><body>${page1(data)}${page2(data)}</body></html>`;
}
