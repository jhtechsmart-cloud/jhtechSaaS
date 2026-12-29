import { describe, expect, it } from "vitest";
import { formatQuoteRecipient } from "./quote-recipient";

describe("formatQuoteRecipient", () => {
  it("담당자·직책 모두 있으면 '담당자 직책', 누락 없음", () => {
    expect(formatQuoteRecipient({ company: "(주)재현테크", manager: "박현석", title: "부장" })).toEqual({
      company: "(주)재현테크",
      contact: "박현석 부장",
      missing: [],
    });
  });
  it("담당자만 → 직책 누락", () => {
    expect(formatQuoteRecipient({ company: "A", manager: "박현석", title: null })).toEqual({
      company: "A",
      contact: "박현석",
      missing: ["title"],
    });
  });
  it("직책만 → 담당자 누락", () => {
    expect(formatQuoteRecipient({ company: "A", manager: null, title: "부장" })).toEqual({
      company: "A",
      contact: "부장",
      missing: ["manager"],
    });
  });
  it("둘 다 없음 → contact null, 둘 다 누락", () => {
    expect(formatQuoteRecipient({ company: "A", manager: undefined, title: undefined })).toEqual({
      company: "A",
      contact: null,
      missing: ["manager", "title"],
    });
  });
  it("공백만 있는 값은 없는 것으로 취급", () => {
    expect(formatQuoteRecipient({ company: "A", manager: "  ", title: " " })).toEqual({
      company: "A",
      contact: null,
      missing: ["manager", "title"],
    });
  });
});
