// 장비 이전 일정 입력 검증(서버 액션 경계). DB CHECK와 같은 한도 — 화면 메시지는 여기서 먼저 걸러 준다.
import { z } from "zod";
import { ReleaseOrderDetailsSchema } from "@jhtechsaas/shared";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜를 입력하세요");

export const relocationPayloadSchema = z
  .object({
    company_id: z.guid().nullable(),
    release_order_id: z.guid().nullable(),
    company: z.string().trim().min(1, "회사명을 입력하세요").max(200),
    contact_phone: z.string().trim().max(32).default(""),
    device_name: z.string().trim().max(500).default(""),
    out_address: z.string().trim().max(500).default(""),
    in_address: z.string().trim().max(500).default(""),
    out_date: dateStr,
    in_date: dateStr,
    memo: z.string().max(2000).default(""),
    // 준비사항은 출고의뢰서 prep 형식 그대로(직접 추가 항목 포함).
    details: z.object({ prep: ReleaseOrderDetailsSchema.shape.prep }),
  })
  .refine((v) => v.in_date >= v.out_date, { message: "반입일은 반출일과 같거나 이후여야 합니다", path: ["in_date"] });

export type RelocationPayload = z.input<typeof relocationPayloadSchema>;

export const relocationStatusSchema = z.enum(["planned", "done", "canceled"]);
export type RelocationStatus = z.infer<typeof relocationStatusSchema>;

export const RELOCATION_STATUS_LABEL: Record<RelocationStatus, string> = {
  planned: "예정",
  done: "완료",
  canceled: "취소",
};
