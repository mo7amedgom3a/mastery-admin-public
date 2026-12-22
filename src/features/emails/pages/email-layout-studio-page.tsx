import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import {
  emailKeys,
  emailQueries,
  previewEmailLayout,
  publishEmailLayout,
  saveEmailLayout,
  type EmailFindings,
  type EmailLayoutDetail,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { toast } from "@/components/ui/toast";
import { EmailPreviewPane, FindingsList } from "@/features/emails/components/email-preview";
import { HtmlEditor } from "@/features/emails/components/html-editor";
import { isConflict, studioError } from "@/features/emails/lib";

/** Edits a layout's HTML (it must keep `{{ content }}`), previews it around a sample e-mail, publishes it. */
export function EmailLayoutStudioPage() {
  const t = useT();
  const key = useParams().layoutKey ?? "";
  const layout = useQuery({ ...emailQueries.layout(key), refetchOnWindowFocus: false });
  if (layout.isLoading) return <Loading />;
  if (layout.error || !layout.data) return <ErrorAlert error={layout.error ?? t("غير موجود", "Not found")} />;
  return <LayoutStudio key={key} initial={layout.data} />;
}

function LayoutStudio({ initial }: { initial: EmailLayoutDetail }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const canPublish = useCan("emails.publish");
  const [server, setServer] = useState(initial);
  const [html, setHtml] = useState(initial.draft_html);
  const [name, setName] = useState(initial.name);
  const [findings, setFindings] = useState<EmailFindings | null>(initial.findings);
  const [sampleType, setSampleType] = useState("onboarding_greeting");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const types = useQuery(emailQueries.types());

  const dirty = html !== server.draft_html || name !== server.name;
  const changed = dirty || server.published_version === 0 || server.draft_html !== server.published_html;

  const accept = (next: EmailLayoutDetail) => {
    setServer(next);
    setFindings(next.findings);
    queryClient.setQueryData(emailKeys.layout(next.layout_key), next);
    void queryClient.invalidateQueries({ queryKey: emailKeys.layouts() });
  };

  const save = useMutation({
    mutationFn: () => saveEmailLayout(server.layout_key, { revision: server.revision, html, name: name.trim() || server.name }),
    onSuccess: (next) => {
      accept(next);
      toast.success(t("حُفظت المسودة", "Draft saved"));
    },
  });

  const publish = useMutation({
    mutationFn: async () => {
      const current = dirty ? await saveEmailLayout(server.layout_key, { revision: server.revision, html, name: name.trim() || server.name }) : server;
      return publishEmailLayout(server.layout_key, current.revision);
    },
    onSuccess: (next) => {
      accept(next);
      setConfirmPublish(false);
      toast.success(t(`نُشر التصميم v${next.published ?? next.published_version}`, `Layout v${next.published ?? next.published_version} published`));
    },
    onError: () => setConfirmPublish(false),
  });

  const reload = async () => {
    const fresh = await queryClient.fetchQuery({ ...emailQueries.layout(server.layout_key), staleTime: 0 });
    setServer(fresh);
    setHtml(fresh.draft_html);
    setName(fresh.name);
    save.reset();
  };

  const render = useCallback(
    (body: { html: string; type_key: string }, signal: AbortSignal) => previewEmailLayout(server.layout_key, body, signal),
    [server.layout_key],
  );

  return (
    <>
      <header className="ma-studio-head">
        <Button kind="ghost" icon="chevronStart" iconDir href="/emails/layouts" label={t("التصاميم", "Layouts")} sm />
        <div className="ma-studio-head__title">
          <h1>{server.name}</h1>
          <div className="ma-studio-head__meta">
            {server.builtin ? <Badge def={{ label: { ar: "الأساسي", en: "Built-in" }, tone: "info" }} /> : null}
            <span className="ma-studio-head__pub">
              {server.published_version ? t(`المنشور v${server.published_version}`, `Live v${server.published_version}`) : t("لم يُنشر بعد", "Not published yet")}
              {dirty ? t(" · تعديلات غير محفوظة", " · unsaved changes") : ""}
            </span>
          </div>
        </div>
        <div className="ma-studio-head__actions">
          {canWrite ? <Button icon="check" label={t("حفظ المسودة", "Save draft")} disabled={!dirty || save.isPending} onClick={() => save.mutate()} /> : null}
          {canPublish ? (
            <Button
              kind="primary"
              label={t("نشر", "Publish")}
              disabled={!changed || Boolean(findings?.errors.length) || publish.isPending}
              onClick={() => setConfirmPublish(true)}
            />
          ) : null}
        </div>
      </header>

      {isConflict(save.error) || isConflict(publish.error) ? (
        <Alert kind="warning" title={t("عدّل شخص آخر هذا التصميم", "Someone else changed this layout")}>
          <Button sm label={t("تحميل الأحدث", "Load latest")} onClick={() => void reload()} />
        </Alert>
      ) : (
        <>
          {save.error ? <ErrorAlert error={studioError(save.error)?.message} title={t("تعذّر الحفظ", "Couldn't save")} /> : null}
          {publish.error ? <ErrorAlert error={studioError(publish.error)?.message} title={t("لم يُنشر", "Not published")} /> : null}
        </>
      )}

      <div className="ma-studio ma-studio--workspace">
        <section className="ma-studio__canvas ma-em-stack" aria-label={t("محرر التصميم", "Layout editor")}>
          <Card>
            <Field id="layout-name" label={t("الاسم", "Name")} value={name} onChange={setName} disabled={!canWrite} maxLength={120} />
          </Card>
          <Alert kind="info" title={t("مكان المحتوى", "Where the content goes")}>
            {t("اكتب ", "Put ")}
            <code dir="ltr">{"{{ content }}"}</code>
            {t(" حيث يظهر نص كل رسالة. المتغيرات العامة مثل ", " where each e-mail's body goes. Shared variables such as ")}
            <code dir="ltr">{"{{ subject }}"}</code>
            {t(" و", " and ")}
            <code dir="ltr">{"{{ support_email }}"}</code>
            {t(" متاحة هنا.", " work here too.")}
          </Alert>
          <HtmlEditor value={html} onChange={setHtml} readOnly={!canWrite} height="640px" label={t("HTML التصميم", "Layout HTML")} />
          <Card title={t("الفحص", "Checks")}>
            <FindingsList findings={findings} />
          </Card>
          {server.versions.length ? (
            <Card title={t("الإصدارات", "Versions")}>
              <ul className="ma-em-findings">
                {server.versions.map((row) => (
                  <li key={row.version}>
                    v{row.version} · {row.published_by_name ?? "—"} · {formatDateTime(row.published_at)}{" "}
                    {canWrite ? <Button sm kind="ghost" label={t("انسخه إلى المحرر", "Load into editor")} onClick={() => setHtml(row.html)} /> : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </section>
        <section className="ma-studio__preview ma-em-stack" aria-label={t("المعاينة", "Preview")}>
          <Field
            id="sample-type"
            label={t("المعاينة برسالة", "Preview with")}
            value={sampleType}
            onChange={setSampleType}
            options={(types.data?.items ?? [{ key: "onboarding_greeting", title: "onboarding_greeting" }]).map((row): [string, string] => [row.key, row.title])}
          />
          <EmailPreviewPane input={{ html, type_key: sampleType }} render={render} onFindings={setFindings} showText={false} />
        </section>
      </div>

      <ConfirmModal
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title={t("نشر التصميم؟", "Publish the layout?")}
        message={t("كل الرسائل التي تستخدم هذا التصميم تتغير خلال دقيقة.", "Every e-mail using this layout changes within a minute.")}
        confirmLabel={t("نشر", "Publish")}
        tone="warning"
        loading={publish.isPending}
        onConfirm={() => publish.mutate()}
      />
    </>
  );
}
