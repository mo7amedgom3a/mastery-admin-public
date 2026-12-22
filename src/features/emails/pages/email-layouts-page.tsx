import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { createEmailLayout, emailKeys, emailQueries, type EmailLayoutRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { studioError } from "@/features/emails/lib";

/** Layouts: the frame (logo, footer, colours) around every e-mail's content. */
export function EmailLayoutsPage() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canWrite = useCan("emails.write");
  const layouts = useQuery(emailQueries.layouts());
  const [creating, setCreating] = useState(false);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [copyFrom, setCopyFrom] = useState("default");

  const create = useMutation({
    mutationFn: () => createEmailLayout({ layout_key: key.trim(), name: name.trim(), copy_from: copyFrom }),
    onSuccess: (layout) => {
      void queryClient.invalidateQueries({ queryKey: emailKeys.layouts() });
      navigate(`/emails/layouts/${layout.layout_key}/studio`);
    },
  });

  const columns: Column<EmailLayoutRow>[] = [
    {
      key: "name",
      header: t("التصميم", "Layout"),
      cell: (row) => (
        <div className="ma-em-type">
          <AppLink to={`/emails/layouts/${row.layout_key}/studio`}>{row.name}</AppLink>
          <small dir="ltr">{row.layout_key}</small>
        </div>
      ),
    },
    {
      key: "state",
      header: t("الحالة", "State"),
      cell: (row) => (
        <div className="ma-em-chips">
          {row.builtin ? <Badge def={{ label: { ar: "الأساسي", en: "Built-in" }, tone: "info" }} /> : null}
          {row.published_version ? <Badge def={{ label: { ar: `v${row.published_version}`, en: `v${row.published_version}` }, tone: "success" }} /> : <Badge def={{ label: { ar: "مسودة", en: "Draft" }, tone: "neutral" }} />}
          {row.has_changes && row.published_version ? <Badge def={{ label: { ar: "تعديلات غير منشورة", en: "Unpublished changes" }, tone: "warning" }} /> : null}
        </div>
      ),
    },
    { key: "updated", header: t("آخر تعديل", "Updated"), cell: (row) => <span className="ma-em-stat">{formatDateTime(row.updated_at)}</span> },
    {
      key: "open",
      header: "",
      exportable: false,
      cell: (row) => <Button sm icon="edit" href={`/emails/layouts/${row.layout_key}/studio`} label={t("فتح المحرر", "Open editor")} />,
    },
  ];

  return (
    <>
      <PageHead
        back={{ href: "/emails", label: t("أنواع الرسائل", "E-mail types") }}
        title={t("التصاميم", "Layouts")}
        sub={t(
          "الإطار حول محتوى كل رسالة. نشر تعديل على تصميم يغيّر كل الرسائل التي تستخدمه.",
          "The frame around each e-mail's content. Publishing a layout changes every e-mail that uses it.",
        )}
        actions={canWrite ? <Button kind="primary" icon="plus" label={t("تصميم جديد", "New layout")} onClick={() => setCreating(true)} /> : null}
      />
      {layouts.isLoading ? <Loading /> : null}
      <ErrorAlert error={layouts.error} />
      {layouts.data ? (
        <Card flush>
          <DataTable columns={columns} rows={layouts.data} exportConfig={false} showColumnToggle={false} />
        </Card>
      ) : null}

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title={t("تصميم جديد", "New layout")}
        footer={
          <>
            <Button kind="primary" label={t("إنشاء وفتح المحرر", "Create and edit")} disabled={!key.trim() || !name.trim() || create.isPending} onClick={() => create.mutate()} />
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setCreating(false)} />
          </>
        }
      >
        <div className="ma-em-stack">
          <Field id="layout-name" label={t("الاسم", "Name")} value={name} onChange={setName} required maxLength={120} />
          <Field
            id="layout-key"
            label={t("المفتاح", "Key")}
            hint={t("حروف إنجليزية صغيرة وأرقام و - أو _، مثل ramadan-2027.", "Lowercase letters, digits, - or _, e.g. ramadan-2027.")}
            value={key}
            onChange={(value) => setKey(value.toLowerCase())}
            required
            dir="ltr"
            maxLength={40}
          />
          <Field
            id="layout-copy"
            label={t("نسخة من", "Copy of")}
            value={copyFrom}
            onChange={setCopyFrom}
            options={(layouts.data ?? []).map((row): [string, string] => [row.layout_key, row.name])}
          />
          <ErrorAlert error={studioError(create.error)?.message} />
        </div>
      </Modal>
    </>
  );
}
