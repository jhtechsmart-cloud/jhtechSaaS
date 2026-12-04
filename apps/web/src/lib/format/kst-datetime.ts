// 한국 시각 "2026. 12. 04. 오전 11:25" 표기. toLocaleString은 서버(Node)와 브라우저의 언어 데이터가 달라
// 'AM'/'오전'으로 갈려 hydration 불일치가 나므로 직접 조립한다(한국은 서머타임이 없어 UTC+9 고정).
export function formatKstDateTime(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const d = new Date(t + 9 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const h = d.getUTCHours();
  return `${d.getUTCFullYear()}. ${p(d.getUTCMonth() + 1)}. ${p(d.getUTCDate())}. ${h < 12 ? "오전" : "오후"} ${p(h % 12 || 12)}:${p(d.getUTCMinutes())}`;
}
