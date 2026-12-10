import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import {
  createCredentialBatch,
  expertCredentialsKeys,
  expertCredentialsQueries,
  resendExpertCredentials,
  setExpertAccountStatus,
  type CredentialBatch,
  type ExpertAccount,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { AppLink } from "@/components/ui/app-link";
import { Alert, Badge, Button, Card, ErrorAlert, Field, Loading, PageHead } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { toast } from "@/components/ui/toast";

import { ACCOUNT_STATUS, BATCH_STATUS } from "../model";

function BatchesTab() {
  const t = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const batches = useQuery(expertCredentialsQueries.batches());
  const create = useMutation({
    mutationFn: () => createCredentialBatch({ include_existing: false }),
    onSuccess: (batch) => {
      void queryClient.invalidateQueries({ queryKey: expertCredentialsKeys.all });
      navigate(`/learning/expert-credentials/${batch.batch_id}`);
    },
  });

  const columns: Column<CredentialBatch>[] = [
    {
      key: "title",
      header: t("القائمة", "Batch"),
      width: "18rem",
      exportValue: (row) => row.title,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/learning/expert-credentials/${row.batch_id}`}>
          <span className="ma-cell-main"><bdi>{row.title}</bdi></span>
          <span className="ma-cell-sub">{formatDateTime(row.created_at)}</span>
        </AppLink>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={BATCH_STATUS[row.status]} /> },
    { key: "included", header: t("سيُرسل لهم", "Included"), align: "end", exportKind: "number", exportValue: (row) => row.included_items, cell: (row) => <span className="ma-num">{row.included_items} / {row.total_items}</span> },
    { key: "flagged", header: t("تحتاج مراجعة", "Flagged"), align: "end", exportKind: "number", exportValue: (row) => row.flagged_items, cell: (row) => <span className="ma-num">{row.flagged_items}</span> },
    { key: "sent", header: t("أُرسل", "Sent"), align: "end", exportKind: "number", exportValue: (row) => row.sent_items, cell: (row) => <span className="ma-num">{row.sent_items}</span> },
    { key: "failed", header: t("فشل", "Failed"), align: "end", exportKind: "number", exportValue: (row) => row.failed_items, cell: (row) => <span className="ma-num">{row.failed_items}</span> },
  ];

  return (
    <>
      <Alert kind="info" title={t("لا يُرسل أي بريد قبل اعتماد مدير عام", "No email goes out before a super admin approves")}>
        {t(
          "أنشئ قائمة بكل الخبراء الذين ليس لهم دخول بعد، وراجع البريد المقترح لكل واحد (من ملف الاستشارات، ثم حساب الطالب، ثم النظام القديم). بعد الاعتماد تُولَّد كلمة مرور عشوائية لكل خبير لحظة الإرسال ولا تُحفظ إلا مشفّرة، ويُطلب منه تغييرها عند أول دخول.",
          "Build a list of every expert without a sign-in and review the suggested email for each (consultant profile, then student account, then the legacy LMS). After approval a random password is generated per expert at send time, stored only hashed, and must be changed at first sign-in.",
        )}
      </Alert>
      {create.error ? <ErrorAlert error={create.error} /> : null}
      {batches.error ? <ErrorAlert error={batches.error} /> : null}
      {batches.isLoading ? <Loading /> : null}
      {batches.data ? (
        <Card
          title={t("القوائم", "Batches")}
          actions={<Button sm kind="primary" icon="plus" label={create.isPending ? t("جارٍ الإنشاء…", "Building…") : t("قائمة جديدة", "New batch")} disabled={create.isPending} onClick={() => create.mutate()} />}
          flush
        >
          <DataTable columns={columns} rows={batches.data.items} empty={t("لا قوائم بعد.", "No batches yet.")} />
        </Card>
      ) : null}
    </>
  );
}

function AccountsTab({ superAdmin }: { superAdmin: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [resendFor, setResendFor] = useState<ExpertAccount | null>(null);
  const accounts = useQuery(expertCredentialsQueries.accounts({ query: search.trim() || undefined, limit: 200 }));
  const refresh = () => void queryClient.invalidateQueries({ queryKey: expertCredentialsKeys.all });
  const status = useMutation({
    mutationFn: (row: ExpertAccount) => setExpertAccountStatus(row.expert_account_id, row.status === "disabled" ? "active" : "disabled"),
    onSuccess: () => {
      toast.success(t("حُدّثت الحالة", "Status updated"));
      refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  });
  const resend = useMutation({
    mutationFn: (row: ExpertAccount) => resendExpertCredentials(row.instructor_id),
    onSuccess: () => {
      setResendFor(null);
      toast.success(t("سيصل الخبير بريد بكلمة مرور جديدة خلال دقيقة", "The expert will get a new password within a minute"));
      refresh();
    },
  });

  const columns: Column<ExpertAccount>[] = [
    {
      key: "name",
      header: t("الخبير", "Expert"),
      width: "16rem",
      exportValue: (row) => row.display_name,
      cell: (row) => (
        <AppLink className="ma-link ma-link--plain" to={`/learning/instructors/${row.instructor_id}`}>
          <span className="ma-cell-main"><bdi>{row.display_name}</bdi></span>
          <span className="ma-cell-sub" dir="ltr">{row.email}</span>
        </AppLink>
      ),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={ACCOUNT_STATUS[row.status]} /> },
    { key: "password", header: t("كلمة المرور", "Password"), exportValue: (row) => (row.must_change_password ? "temporary" : "own"), cell: (row) => (row.must_change_password ? t("مؤقتة", "Temporary") : t("اختارها الخبير", "Chosen by expert")) },
    { key: "sent", header: t("أُرسلت", "Sent"), exportKind: "datetime", exportValue: (row) => row.credentials_sent_at, cell: (row) => (row.credentials_sent_at ? formatDateTime(row.credentials_sent_at) : "—") },
    { key: "login", header: t("آخر دخول", "Last sign-in"), exportKind: "datetime", sortable: true, sortValue: (row) => row.last_login_at ?? "", exportValue: (row) => row.last_login_at, cell: (row) => (row.last_login_at ? formatDateTime(row.last_login_at) : "—") },
    {
      key: "actions",
      header: "",
      exportable: false,
      cell: (row) => (
        <span className="ma-cell-flex" style={{ gap: 6 }}>
          <Button sm kind="ghost" label={row.status === "disabled" ? t("تفعيل", "Enable") : t("إيقاف", "Disable")} disabled={status.isPending} onClick={() => status.mutate(row)} />
          {superAdmin ? <Button sm kind="ghost" label={t("كلمة مرور جديدة", "New password")} onClick={() => setResendFor(row)} /> : null}
        </span>
      ),
    },
  ];

  return (
    <>
      {accounts.error ? <ErrorAlert error={accounts.error} /> : null}
      <Card title={accounts.data ? t(`${accounts.data.total} حساب`, `${accounts.data.total} account(s)`) : t("الحسابات", "Accounts")} flush>
        <DataTable
          columns={columns}
          rows={accounts.data?.items ?? []}
          loading={accounts.isLoading}
          toolbar={<Field id="expert-accounts-search" type="search" label={t("بحث", "Search")} value={search} onChange={setSearch} placeholder={t("الاسم أو البريد", "Name or email")} />}
          empty={t("لا حسابات بعد. تُنشأ عند إرسال أول قائمة.", "No accounts yet. They are created when the first batch is sent.")}
        />
      </Card>
      <ConfirmModal
        open={!!resendFor}
        onOpenChange={(open) => !open && setResendFor(null)}
        title={t("إرسال كلمة مرور جديدة", "Send a new password")}
        message={t(
          `يصل ${resendFor?.display_name ?? ""} بريد بكلمة مرور جديدة على ${resendFor?.email ?? ""}، وتتوقف كلمة المرور الحالية وكل جلساته فور الإرسال.`,
          `${resendFor?.display_name ?? ""} gets a new password at ${resendFor?.email ?? ""}; the current password and all sessions stop working once it is sent.`,
        )}
        confirmLabel={t("إرسال", "Send")}
        tone="primary"
        loading={resend.isPending}
        onConfirm={() => resendFor && resend.mutate(resendFor)}
      />
      {resend.error ? <ErrorAlert error={resend.error} /> : null}
    </>
  );
}

/** Trainers → Expert sign-ins: credentials batches (super admin approves, then they are emailed) and accounts. */
export function ExpertCredentialsPage() {
  const t = useT();
  const [tab, setTab] = useState<"batches" | "accounts">("batches");
  const batches = useQuery(expertCredentialsQueries.batches());
  const superAdmin = batches.data?.is_super_admin ?? false;

  return (
    <>
      <PageHead
        back={{ href: "/learning/instructors", label: t("المدربون", "Instructors") }}
        title={t("دخول الخبراء", "Expert sign-ins")}
        sub={
          <>
            {t("كلمات مرور لوحة الخبير: قوائم الإرسال وحسابات الخبراء. الخبير يدخل من ", "Expert dashboard passwords: send batches and expert accounts. Experts sign in at ")}
            <bdi dir="ltr">/expert/login</bdi>
          </>
        }
      />
      <div className="ma-cell-flex" style={{ gap: 6 }} role="tablist" aria-label={t("الأقسام", "Sections")}>
        {([["batches", t("قوائم الإرسال", "Send batches")], ["accounts", t("الحسابات", "Accounts")]] as const).map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} aria-pressed={tab === key} className="ma-chip" onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "batches" ? <BatchesTab /> : <AccountsTab superAdmin={superAdmin} />}
    </>
  );
}

export default ExpertCredentialsPage;
