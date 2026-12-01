import { describe, expect, it } from "vitest";
import { isOthersDraft } from "./draft-owner";

// 현장 이어쓰기 — 작성 중(draft) 리포트는 작성자 본인만 저장·서명 업로드 가능(RPC·스토리지 정책).
// 관리자(전체 조회)는 남의 draft도 조회되므로, 화면이 열기 전에 막아야 '저장 실패'가 반복되지 않는다.
describe("isOthersDraft", () => {
  it("남이 작성 중인 리포트 → true", () => {
    expect(isOthersDraft({ status: "draft", created_by: "u-other" }, "u-me")).toBe(true);
  });
  it("내가 작성 중인 리포트 → false", () => {
    expect(isOthersDraft({ status: "draft", created_by: "u-me" }, "u-me")).toBe(false);
  });
  it("확정 이후 리포트는 작성자와 무관하게 false(완료 화면으로 보여줌)", () => {
    expect(isOthersDraft({ status: "issued", created_by: "u-other" }, "u-me")).toBe(false);
  });
});
