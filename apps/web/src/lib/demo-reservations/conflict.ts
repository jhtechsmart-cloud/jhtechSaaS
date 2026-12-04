// 동시 예약 충돌로 DB가 거부한 저장인지 — 23P01(겹침 제약 위반) 또는 40P01(동시 INSERT가 서로의
// 겹침 검사를 기다리다 한쪽이 취소됨). 둘 다 한 건만 저장된 정상 차단이라 같은 '충돌' 안내를 쓴다.
export function isReservationConflict(code: string | null | undefined): boolean {
  return code === "23P01" || code === "40P01";
}
