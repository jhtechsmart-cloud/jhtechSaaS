"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { createFeedbackAction } from "@/lib/feedback/actions";
import { FEEDBACK_MAX_PHOTOS } from "@/lib/feedback/logic";

// 수정요청 작성 폼 — 제목·내용·화면 캡처(최대 3장). 사진은 브라우저에서 최대 1600px JPEG로 줄여
// feedback-photos/<내 uid>/<uuid>.jpg 에 올리고, 제출 시 서버가 실제 이미지인지 다시 확인한다.

type Photo = { path: string; url: string; state: "uploading" | "done" | "error" };
const ORIGINAL_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function compressImage(file: File): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

export function FeedbackForm({ userId }: { userId: string }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const uploading = photos.some((p) => p.state === "uploading");

  async function addFiles(files: FileList | null) {
    if (!files) return;
    const room = FEEDBACK_MAX_PHOTOS - photos.length;
    const picked = Array.from(files).slice(0, Math.max(0, room));
    if (files.length > room) setError(`사진은 최대 ${FEEDBACK_MAX_PHOTOS}장까지 첨부할 수 있습니다`);
    const supabase = createSupabaseBrowserClient();
    for (const file of picked) {
      // 줄이기에 실패하면(브라우저가 디코드 못 함) JPG·PNG·WEBP 원본은 그대로 올린다 — 서버가 다시 확인
      const compressed = await compressImage(file);
      const original = ORIGINAL_EXT[file.type];
      const blob: Blob | null = compressed ?? (original ? file : null);
      const ext = compressed ? "jpg" : (original ?? "jpg");
      const path = `${userId}/${crypto.randomUUID()}.${ext}`;
      const url = URL.createObjectURL(file);
      setPhotos((prev) => [...prev, { path, url, state: "uploading" }]);
      const ok =
        blob !== null &&
        !(
          await supabase.storage
            .from("feedback-photos")
            .upload(path, blob, { contentType: compressed ? "image/jpeg" : file.type, upsert: false })
        ).error;
      setPhotos((prev) => prev.map((p) => (p.path === path ? { ...p, state: ok ? "done" : "error" } : p)));
      if (!ok) setError("사진을 올리지 못했습니다 — 이미지 파일인지 확인하고 다시 시도하세요");
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function removePhoto(path: string) {
    setPhotos((prev) => prev.filter((p) => p.path !== path));
    // 아직 제출 전이라 스토리지 정책이 삭제를 허용한다(실패해도 고아 파일 1개라 무해)
    await createSupabaseBrowserClient().storage.from("feedback-photos").remove([path]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await createFeedbackAction({
        title,
        body,
        photos: photos.filter((p) => p.state === "done").map((p) => p.path),
      });
      if ("error" in res) {
        setError(res.error);
        return;
      }
      router.push(`/admin/feedback/${res.id}?created=1`);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5">
      <label className="flex flex-col gap-1">
        <span className="text-small font-medium text-text">제목</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
          placeholder="예: 견적서 저장 버튼을 누르면 화면이 멈춰요"
          className="rounded-md border border-border px-3 py-2 text-body"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-small font-medium text-text">내용</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={5000}
          rows={7}
          placeholder={"어느 화면에서, 무엇을 했을 때, 어떻게 됐는지 적어 주세요.\n예: 견적 > 견적 작성에서 장비를 고르고 저장을 누르면 '저장 실패'가 떠요."}
          className="rounded-md border border-border px-3 py-2 text-body"
        />
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-small font-medium text-text">
          화면 캡처 <span className="text-muted">(선택 · 최대 {FEEDBACK_MAX_PHOTOS}장)</span>
        </span>
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <div key={p.path} className="relative size-24 overflow-hidden rounded-md border border-border bg-surface-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- 로컬 미리보기(blob URL) */}
              <img src={p.url} alt="첨부 미리보기" className="size-full object-cover" />
              {p.state !== "done" && (
                <span className="absolute inset-x-0 bottom-0 bg-black/60 py-0.5 text-center text-micro text-white">
                  {p.state === "uploading" ? "올리는 중…" : "실패"}
                </span>
              )}
              <button
                type="button"
                onClick={() => removePhoto(p.path)}
                aria-label="사진 삭제"
                className="absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-micro text-white"
              >
                ✕
              </button>
            </div>
          ))}
          {photos.length < FEEDBACK_MAX_PHOTOS && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex size-24 items-center justify-center rounded-md border border-dashed border-border text-small text-muted hover:bg-surface-2"
            >
              + 사진 추가
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          data-testid="feedback-photo-input"
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>

      {error && <p className="text-small text-danger">{error}</p>}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending || uploading}
          className="rounded-md bg-accent px-5 py-2 text-small font-medium text-white disabled:opacity-50"
        >
          {pending ? "등록 중…" : "수정요청 등록"}
        </button>
      </div>
    </form>
  );
}
