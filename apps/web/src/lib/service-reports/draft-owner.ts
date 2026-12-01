// 작성 중(draft) 리포트의 작성자 판정(순수 함수).
// draft 저장(upsert_service_report)·서명/사진 업로드(스토리지 정책)는 작성자 본인만 허용된다.
// 관리자처럼 전체 조회 권한이 있으면 남의 draft도 조회되므로, 이어쓰기 화면을 열기 전에 이 판정으로 막는다.
export function isOthersDraft(row: { status: string; created_by: string }, userId: string): boolean {
  return row.status === "draft" && row.created_by !== userId;
}
