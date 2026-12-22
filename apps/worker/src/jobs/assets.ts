import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// 워커 번들 자산(폰트·도장·배경·회사로고)을 base64 data-URI로 1회 로드해 캐시.
let fontUri: string | null = null;
let stampUri: string | null = null;
let bgUri: string | null = null;
let logoUri: string | null = null;
let logoCutterUri: string | null = null;
let logoPrinterUri: string | null = null;
let topBannerUri: string | null = null;
let modelFontUri: string | null = null;
let contractTitleFontUri: string | null = null;
let contractBorderUri: string | null = null;
let contractOrnamentUri: string | null = null;
let contractFooterLogoUri: string | null = null;

async function toDataUri(relPath: string, mime: string): Promise<string> {
  const abs = fileURLToPath(new URL(`../../assets/${relPath}`, import.meta.url));
  const buf = await readFile(abs);
  return `data:${mime};base64,${buf.toString("base64")}`;
}

export async function getFontDataUri(): Promise<string> {
  if (!fontUri) fontUri = await toDataUri("NotoSansKR-Regular.otf", "font/otf");
  return fontUri;
}
export async function getStampDataUri(): Promise<string> {
  if (!stampUri) stampUri = await toDataUri("stamp.png", "image/png");
  return stampUri;
}
export async function getQuoteBgDataUri(): Promise<string> {
  if (!bgUri) bgUri = await toDataUri("quote-bg.jpg", "image/jpeg");
  return bgUri;
}
export async function getCompanyLogoDataUri(): Promise<string> {
  if (!logoUri) logoUri = await toDataUri("company-logo.png", "image/png");
  return logoUri;
}
// 장비 종류별 좌상단 회사로고 — 커팅기/프린터. 대분류 quote_logo_kind에 따라 선택.
export async function getCompanyLogoCutterDataUri(): Promise<string> {
  if (!logoCutterUri) logoCutterUri = await toDataUri("company-logo-cutter.png", "image/png");
  return logoCutterUri;
}
export async function getCompanyLogoPrinterDataUri(): Promise<string> {
  if (!logoPrinterUri) logoPrinterUri = await toDataUri("company-logo-printer.png", "image/png");
  return logoPrinterUri;
}
export async function getTopBannerDataUri(): Promise<string> {
  if (!topBannerUri) topBannerUri = await toDataUri("top-banner.png", "image/png");
  return topBannerUri;
}
// 상단 모델명 텍스트용 Arimo Bold Italic(Arial 메트릭 호환 오픈폰트).
// Railway(Linux) 크롬엔 Arial이 없어 임베드 필수 — 미임베드 시 서버 발행본만 폰트가 달라진다.
export async function getModelFontDataUri(): Promise<string> {
  if (!modelFontUri) modelFontUri = await toDataUri("Arimo-BoldItalic.ttf", "font/ttf");
  return modelFontUri;
}

// 상품공급계약서 — 제목 명조(Noto Serif KR Bold, OFL, 제목 글자만 서브셋)와 양식에서 추출한
// 테두리(전면)·제목 장식·하단 로고 이미지.
export async function getContractTitleFontDataUri(): Promise<string> {
  if (!contractTitleFontUri) contractTitleFontUri = await toDataUri("NotoSerifKR-Bold-subset.otf", "font/otf");
  return contractTitleFontUri;
}
export async function getContractBorderDataUri(): Promise<string> {
  if (!contractBorderUri) contractBorderUri = await toDataUri("contract-border.png", "image/png");
  return contractBorderUri;
}
export async function getContractOrnamentDataUri(): Promise<string> {
  if (!contractOrnamentUri) contractOrnamentUri = await toDataUri("contract-ornament.png", "image/png");
  return contractOrnamentUri;
}
export async function getContractFooterLogoDataUri(): Promise<string> {
  if (!contractFooterLogoUri) contractFooterLogoUri = await toDataUri("contract-footer-logo.png", "image/png");
  return contractFooterLogoUri;
}
