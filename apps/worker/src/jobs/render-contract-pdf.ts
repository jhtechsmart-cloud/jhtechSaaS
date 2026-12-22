import { getBrowser } from "./browser";

// 상품공급계약서 HTML → 크롬 print-to-PDF(A4 2쪽). 출고의뢰서와 같은 인프라(상주 크롬·인라인 자산).
// 쪽 크기·여백은 HTML의 @page/.page가 정하므로 여백 0.
export async function buildContractPdf(html: string): Promise<Uint8Array> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", bottom: "0", left: "0", right: "0" },
    });
    return pdf;
  } finally {
    await page.close();
  }
}
