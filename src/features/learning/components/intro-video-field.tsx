import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";

import { ErrorAlert, Field } from "@/components/ui/kit";
import { studioKeys, uploadStudioVideo, VIDEO_UPLOAD_TYPES } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { videoFileUrl } from "@/lib/youtube";

/** Whether this browser can read the file as a video. A phone's HEVC recording often can't play for visitors. */
function canPlay(file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const finish = (ok: boolean) => {
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => finish(video.videoWidth > 0);
    video.onerror = () => finish(false);
    video.src = url;
  });
}

/**
 * A product's intro video: a file uploaded to the product (straight to the public bucket, with a presigned URL),
 * or a link typed in the field. `value` is what the product stores: the uploaded file's URL, or the link.
 */
export function IntroVideoField({
  id,
  label,
  placeholder,
  hint,
  error,
  disabled,
  productRef,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  /** The product the file belongs to; without it only a link can be set. */
  productRef?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const latest = useRef(onChange);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const file = videoFileUrl(value);

  // The rest of the form stays editable during a long upload: attach the video with the newest callback.
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => () => upload.current?.abort(), []);

  const start = async (chosen: File) => {
    if (!productRef) return;
    setFailure(null);
    if (!VIDEO_UPLOAD_TYPES.includes(chosen.type) || !(await canPlay(chosen))) {
      setFailure(new Error(t("لا يمكن تشغيل هذا الملف في المتصفح. ارفع فيديو MP4 بترميز H.264 أو WebM.", "Browsers can't play this file. Upload an MP4 (H.264) or WebM video.")));
      return;
    }
    const controller = new AbortController();
    upload.current = controller;
    setProgress(0);
    try {
      const asset = await uploadStudioVideo(productRef, chosen, { onProgress: setProgress, signal: controller.signal });
      if (controller.signal.aborted) return;
      latest.current(asset.url);
      void queryClient.invalidateQueries({ queryKey: studioKeys.assets(productRef) });
    } catch (cause) {
      if (!controller.signal.aborted) setFailure(cause);
    } finally {
      if (upload.current === controller) {
        upload.current = null;
        setProgress(null);
      }
    }
  };

  const percent = progress === null ? 0 : Math.round(progress * 100);
  return (
    <div className="ma-intro-video">
      {file ? (
        <div className="ma-field">
          <span className="ma-label">{label}</span>
          <video key={file} src={file} controls preload="metadata" aria-label={label} className="ma-intro-video__player" />
        </div>
      ) : (
        <Field id={id} dir="ltr" label={label} placeholder={placeholder} hint={hint} error={error} disabled={disabled || progress !== null} value={value} onChange={onChange} />
      )}
      {productRef && !disabled ? (
        <div className="ma-intro-video__bar">
          {progress === null ? (
            <button type="button" className="ma-sblock__btn" onClick={() => input.current?.click()}>
              <Upload size={14} aria-hidden /> {file ? t("استبدال الفيديو", "Replace video") : t("رفع فيديو", "Upload a video")}
            </button>
          ) : (
            <>
              <progress max={100} value={percent} aria-label={t("تقدّم رفع الفيديو", "Video upload progress")} />
              <span className="ma-muted">{percent}%</span>
              <button type="button" className="ma-sblock__btn" onClick={() => upload.current?.abort()}>
                <X size={14} aria-hidden /> {t("إلغاء الرفع", "Cancel upload")}
              </button>
            </>
          )}
          {file && progress === null ? (
            <button type="button" className="ma-sblock__btn" onClick={() => onChange("")}>
              <X size={14} aria-hidden /> {t("إزالة الفيديو", "Remove video")}
            </button>
          ) : null}
          <input
            ref={input}
            type="file"
            hidden
            accept={VIDEO_UPLOAD_TYPES.join(",")}
            aria-label={t("ملف الفيديو التعريفي", "Intro video file")}
            onChange={(event) => {
              const chosen = event.target.files?.[0];
              event.target.value = "";
              if (chosen) void start(chosen);
            }}
          />
          <span className="ma-muted">{t("MP4 أو WebM، حتى 500 ميجابايت.", "MP4 or WebM, up to 500 MB.")}</span>
        </div>
      ) : null}
      <ErrorAlert error={failure} title={t("تعذّر رفع الفيديو", "Couldn't upload the video")} />
    </div>
  );
}
