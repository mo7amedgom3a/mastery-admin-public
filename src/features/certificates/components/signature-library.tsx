import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  certificateKeys,
  certificateQueries,
  saveCertificateSignature,
  type CertificateSignature,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { buttonClass } from "@/components/ui/button";
import { Badge, Button, Card, ErrorAlert, Loading } from "@/components/ui/kit";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Reads a picked file as a data URI, or explains why it was refused. */
function readImage(file: File, t: ReturnType<typeof useT>): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) {
    return Promise.reject(new Error(t("اختر صورة PNG أو JPEG أو WebP.", "Choose a PNG, JPEG or WebP image.")));
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return Promise.reject(new Error(t("الحد الأقصى لحجم الصورة 2 ميغابايت.", "Images can be up to 2 MB.")));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("read")));
    reader.onerror = () => reject(reader.error ?? new Error("read"));
    reader.readAsDataURL(file);
  });
}

/**
 * The handwritten signatures printed above each signatory's name on the completion certificate and the CPD
 * page. Matched by name (case and dots ignored), so one upload covers every product that lists that person.
 */
export function SignatureLibrary() {
  const t = useT();
  const query = useQuery(certificateQueries.signatures());
  if (query.isLoading) return <Loading />;
  return (
    <Card title={t("تواقيع الموقّعين", "Signatory signatures")}>
      <p className="ma-help" style={{ marginTop: 0 }}>
        {t(
          "يُطبع التوقيع فوق اسم الموقّع في شهادة الإتمام وشهادة CPD. تتم المطابقة بالاسم كما هو مكتوب في إعدادات الشهادة. يُفضّل صورة PNG بخلفية شفافة.",
          "The signature prints above the signatory's name on the completion and CPD certificates. It is matched by the name as written in the certificate settings. A PNG with a transparent background works best.",
        )}
      </p>
      <ErrorAlert error={query.error} />
      <div style={{ display: "grid", gap: 10 }}>
        {(query.data ?? []).map((signature) => (
          <SignatureRow key={signature.name} signature={signature} />
        ))}
        <NewSignatureRow existing={(query.data ?? []).map((s) => s.name)} />
      </div>
    </Card>
  );
}

function useSaveSignature() {
  const t = useT();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveCertificateSignature,
    onSuccess: (items, body) => {
      queryClient.setQueryData(certificateKeys.signatures(), items);
      toast.success(body.image ? t("تم حفظ التوقيع", "Signature saved") : t("تمت إزالة التوقيع المرفوع", "Uploaded signature removed"));
    },
  });
}

function SignaturePreview({ src }: { src: string | null | undefined }) {
  const t = useT();
  return (
    <div
      style={{
        width: 150,
        height: 64,
        display: "grid",
        placeItems: "center",
        border: "1px solid var(--line, #e5e5ea)",
        borderRadius: 8,
        background: "#fff",
        flex: "none",
      }}
    >
      {src ? (
        <img src={src} alt="" style={{ maxWidth: 140, maxHeight: 56, objectFit: "contain" }} />
      ) : (
        <span className="ma-help" style={{ margin: 0 }}>
          {t("بدون توقيع", "No signature")}
        </span>
      )}
    </div>
  );
}

function UploadButton({
  label,
  disabled,
  onPick,
}: {
  label: string;
  disabled: boolean;
  onPick: (dataUri: string) => void;
}) {
  const t = useT();
  return (
    <label className={buttonClass({ variant: "soft", size: "sm" })} style={{ cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.6 : 1 }}>
      {label}
      <input
        type="file"
        accept={IMAGE_TYPES.join(",")}
        disabled={disabled}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          readImage(file, t).then(onPick, (error: Error) => toast.error(error.message));
        }}
      />
    </label>
  );
}

function SignatureRow({ signature }: { signature: CertificateSignature }) {
  const t = useT();
  const canWrite = useCan("certificates.write");
  const save = useSaveSignature();
  const shown = signature.image ?? signature.bundled_image ?? null;
  const busy = save.isPending;

  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <SignaturePreview src={shown} />
      <div style={{ flex: 1, minWidth: 180 }}>
        <bdi dir="ltr" style={{ fontWeight: 600 }}>
          {signature.name}
        </bdi>
        <div style={{ display: "flex", gap: 6, marginTop: 4, alignItems: "center" }}>
          {signature.image ? (
            <Badge def={{ label: { ar: "مرفوع", en: "Uploaded" }, tone: "success" }} />
          ) : signature.bundled ? (
            <Badge def={{ label: { ar: "افتراضي", en: "Default" }, tone: "info" }} />
          ) : (
            <Badge def={{ label: { ar: "بدون توقيع", en: "Missing" }, tone: "warning" }} />
          )}
          {signature.updated_at ? <span className="ma-help" style={{ margin: 0 }}>{formatDate(signature.updated_at)}</span> : null}
        </div>
        <ErrorAlert error={save.error} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <UploadButton
          label={shown ? t("استبدال", "Replace") : t("رفع توقيع", "Upload")}
          disabled={!canWrite || busy}
          onPick={(image) => save.mutate({ name: signature.name, image })}
        />
        {signature.image ? (
          <Button
            sm
            kind="ghost"
            label={signature.bundled ? t("استعادة الافتراضي", "Use default") : t("إزالة", "Remove")}
            disabled={!canWrite || busy}
            onClick={() => save.mutate({ name: signature.name, image: null })}
          />
        ) : null}
      </div>
    </div>
  );
}

/** A signature for a signatory not listed yet (e.g. an expert named in one product's certificate settings). */
function NewSignatureRow({ existing }: { existing: string[] }) {
  const t = useT();
  const canWrite = useCan("certificates.write");
  const save = useSaveSignature();
  const [name, setName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const key = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const duplicate = existing.some((n) => key(n) === key(name));
  const ready = canWrite && name.trim() !== "" && image !== null && !save.isPending;

  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        alignItems: "center",
        flexWrap: "wrap",
        borderTop: "1px solid var(--line, #e5e5ea)",
        paddingTop: 12,
      }}
    >
      <SignaturePreview src={image} />
      <div style={{ flex: 1, minWidth: 180 }}>
        <input
          className="ma-input"
          dir="ltr"
          placeholder={t("اسم الموقّع كما يظهر في الشهادة", "Signatory name as printed on the certificate")}
          value={name}
          maxLength={120}
          disabled={!canWrite}
          onChange={(event) => setName(event.target.value)}
        />
        {duplicate ? (
          <p className="ma-help" style={{ marginBottom: 0 }}>
            {t("هذا الاسم موجود أعلاه؛ الحفظ سيستبدل توقيعه.", "This name is listed above; saving replaces its signature.")}
          </p>
        ) : null}
        <ErrorAlert error={save.error} />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <UploadButton label={t("اختيار صورة", "Choose image")} disabled={!canWrite || save.isPending} onPick={setImage} />
        <Button
          sm
          kind="primary"
          label={t("إضافة", "Add")}
          disabled={!ready}
          onClick={() =>
            image &&
            save.mutate(
              { name: name.trim(), image },
              {
                onSuccess: () => {
                  setName("");
                  setImage(null);
                },
              },
            )
          }
        />
      </div>
    </div>
  );
}
