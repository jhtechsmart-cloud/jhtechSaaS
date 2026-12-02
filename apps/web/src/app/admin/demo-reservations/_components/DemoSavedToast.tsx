"use client";

import { useEffect } from "react";
import { toast } from "sonner";

// 등록 성공 후 목록 도착 시 토스트 — 세션 플래그(고객 SavedToast 패턴, 네비게이션 너머 전달).
export function DemoSavedToast() {
  useEffect(() => {
    // 값: "1"(=등록, 이전 형식 호환) / "updated"(=수정) — 수정했는데 '등록되었습니다'가 뜨던 문제.
    const flag = sessionStorage.getItem("jh-demo-saved");
    if (flag) {
      sessionStorage.removeItem("jh-demo-saved");
      const msg = flag === "updated" ? "예약이 수정되었습니다" : "예약이 등록되었습니다";
      // 다음 틱으로 미룸 — 같은 커밋의 Toaster 구독이 끝난 뒤 띄워야 유실되지 않는다.
      setTimeout(() => toast.success(msg), 0);
    }
  }, []);
  return null;
}
