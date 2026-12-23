import { describe, expect, test } from "vitest";
import { resolveRecipientContact } from "./quote-recipient";

describe("resolveRecipientContact", () => {
  test("고객 담당자·직책이 있으면 그대로", () => {
    expect(resolveRecipientContact({ manager: "박현석", manager_title: "부장" }, "대표자")).toEqual({
      recipientManager: "박현석",
      recipientTitle: "부장",
    });
  });
  test("고객 담당자가 비면 의뢰 이름으로 폴백(직책 null)", () => {
    expect(resolveRecipientContact({ manager: " ", manager_title: "부장" }, "김대표")).toEqual({
      recipientManager: "김대표",
      recipientTitle: null,
    });
  });
  test("고객 미연결(공개폼)이면 의뢰 이름으로 폴백", () => {
    expect(resolveRecipientContact(null, "김대표")).toEqual({ recipientManager: "김대표", recipientTitle: null });
  });
  test("둘 다 없으면 null(회사명만)", () => {
    expect(resolveRecipientContact(undefined, "  ")).toEqual({ recipientManager: null, recipientTitle: null });
  });
});
