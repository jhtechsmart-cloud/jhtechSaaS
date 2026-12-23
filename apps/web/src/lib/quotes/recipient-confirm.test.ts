import { describe, expect, it } from "vitest";
import { buildRecipientConfirm } from "./recipient-confirm";

const base = { company: "(주)재현테크", linked: true };

describe("buildRecipientConfirm", () => {
  it("담당자·직책 모두 있으면 확인 불필요", () => {
    expect(buildRecipientConfirm({ ...base, manager: "박현석", title: "부장" })).toBeNull();
  });
  it("담당자만 → 직책 누락 안내 + 미리보기 contact", () => {
    const r = buildRecipientConfirm({ ...base, manager: "박현석", title: null })!;
    expect(r.message).toBe("고객 정보에 직책이(가) 없습니다. 견적서에는 아래처럼 표시됩니다.");
    expect(r.contact).toBe("박현석");
  });
  it("직책만 → 담당자 누락 안내", () => {
    const r = buildRecipientConfirm({ ...base, manager: " ", title: "부장" })!;
    expect(r.message).toContain("담당자 이름이(가) 없습니다");
    expect(r.contact).toBe("부장");
  });
  it("둘 다 없음 → 담당자 이름과 직책", () => {
    const r = buildRecipientConfirm({ ...base, manager: null, title: null })!;
    expect(r.message).toContain("담당자 이름과 직책이(가) 없습니다");
    expect(r.contact).toBeNull();
  });
  it("연결 고객 없음 → 회사명만 안내(값이 있어도 무시)", () => {
    const r = buildRecipientConfirm({ company: "A", linked: false, manager: "박", title: "부장" })!;
    expect(r.message).toBe("이 의뢰는 고객 정보와 연결되어 있지 않아 회사명만 표시됩니다.");
    expect(r.contact).toBeNull();
    expect(r.linked).toBe(false);
  });
});
