import { apiDate } from "@/lib/dates";
import { listLmsUnconfirmedEmails, lmsEmailKeys, type LmsEmailAccount } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { customerHref } from "@/lib/refs";
import { initialsOf, lmsEmailBadge, LMS_STOPPED_BADGE } from "@/lib/status";
import { AppLink } from "@/components/ui/app-link";
import { type Column } from "@/components/ui/data-table";
import { Avatar, Badge, PageHead } from "@/components/ui/kit";
import { PagedList, type ListFilter } from "@/components/ui/paged-list";
import { LmsEmailToggle } from "@/features/customers/components/lms-email-confirmation";

/**
 * LMS accounts whose e-mail is not confirmed: the LMS refuses to sign them in and the customer sees only
 * the generic sign-in error. The team confirms them here; the change is written to the LMS at once.
 */
export default function LmsEmailPage() {
  const t = useT();
  const columns: Column<LmsEmailAccount>[] = [
    {
      key: "customer",
      header: t("العميل", "Customer"),
      exportValue: (row) => row.full_name || "",
      cell: (row) => (
        <AppLink to={customerHref(row.customer_ref)} className="ma-cell-flex ma-link ma-link--plain">
          <Avatar initials={initialsOf(row.full_name || row.email || "")} color={row.customer_id ? "var(--teal)" : "var(--purple)"} />
          <span>
            <span className="ma-cell-main">{row.full_name || "—"}</span>
            <span className="ma-cell-sub"><bdi>{row.email ?? "—"}</bdi></span>
          </span>
        </AppLink>
      ),
    },
    { key: "phone", header: t("الهاتف", "Phone"), exportValue: (row) => row.phone ?? "", cell: (row) => <bdi>{row.phone || "—"}</bdi> },
    { key: "lms", header: t("رقم المنصة", "LMS id"), align: "end", exportValue: (row) => row.lms_user_id, cell: (row) => <span className="ma-num">{row.lms_user_id}</span> },
    {
      key: "state",
      header: t("البريد في المنصة", "E-mail in LMS"),
      exportValue: (row) => (row.email_confirmed ? "confirmed" : "unconfirmed"),
      cell: (row) => (
        <span className="ma-cell-flex">
          <Badge def={lmsEmailBadge(row.email_confirmed)} />
          {row.lms_stopped ? <Badge def={LMS_STOPPED_BADGE} /> : null}
        </span>
      ),
    },
    { key: "added", header: t("التسجيل", "Created"), exportKind: "datetime", exportValue: (row) => (row.added_at ? apiDate(row.added_at) : null), cell: (row) => formatDateTime(row.added_at) },
    { key: "action", header: "", cell: (row) => <LmsEmailToggle account={row} /> },
  ];

  const filters: ListFilter[] = [
    {
      key: "scope",
      label: t("المتعلمون فقط", "Learners only"),
      options: [{ value: "every", label: t("كل الحسابات", "All accounts") }],
    },
  ];

  return (
    <>
      <PageHead
        title={t("تأكيد البريد في المنصة", "LMS e-mail confirmation")}
        sub={t(
          "حسابات بريدها غير مؤكَّد في المنصة، فترفض المنصة دخولها ويرى العميل «حدث خطأ أثناء تسجيل الدخول». أكِّد البريد ليتمكن من الدخول؛ يُكتب التغيير في المنصة فورًا ويُسجَّل.",
          "Accounts whose e-mail is unconfirmed in the LMS: the LMS refuses their sign-in and the customer sees the generic error. Confirm the e-mail to let them in; the change is written to the LMS at once and audited.",
        )}
      />
      <PagedList
        queryKeyBase={[...lmsEmailKeys.all, "list"]}
        fetchPage={({ query, offset, limit, filters: selected }) =>
          listLmsUnconfirmedEmails({ query, offset, limit, scope: selected.scope === "every" ? "all" : "learners" })
        }
        columns={columns}
        filters={filters}
        searchPlaceholder={t("ابحث بالبريد أو الاسم أو الهاتف أو رقم المنصة…", "Search e-mail, name, phone or LMS id…")}
        empty={t("لا حسابات بريدها غير مؤكَّد.", "No accounts with an unconfirmed e-mail.")}
        maxPageSize={200}
        refreshOnFocus
        exportConfig={{ filename: "lms-unconfirmed-emails", title: t("تأكيد البريد في المنصة", "LMS e-mail confirmation"), fetchSize: 200 }}
      />
    </>
  );
}
