import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { accessQueries, type AdminScopeOption, type AdminScopeUsage } from "@/lib/api";
import { useLang, useT } from "@/lib/i18n";
import { Card, ErrorAlert, Kpi, Loading, PageHead } from "@/components/ui/kit";
import { DataTable, type Column } from "@/components/ui/data-table";
import { SelectField } from "@/components/ui/select";

import { VERB_FALLBACK, VERB_TONE } from "../components/verb-tone";

type Row = AdminScopeOption & { area: string; areaLabel: string; usage?: AdminScopeUsage };

const HOLDERS_SHOWN = 3;
/** Radix Select refuses empty option values, so "no filter" has its own value. */
const ALL = "all";

/**
 * Every action an admin can be granted: what it does (verb), the records it works on, the pages
 * it opens and who holds it today (policies, and the active admins it reaches). Read-only: grant
 * actions from a policy or a user's inline policy.
 */
export default function ActionsPage() {
  const t = useT();
  const lang = useLang();
  const catalog = useQuery(accessQueries.scopes());
  const usage = useQuery(accessQueries.scopeUsage());
  const [search, setSearch] = useState("");
  const [area, setArea] = useState(ALL);
  const [verb, setVerb] = useState(ALL);
  const [held, setHeld] = useState<typeof ALL | "held" | "unused">(ALL);

  const pick = (labels?: Record<string, string>, fallback = "") =>
    labels?.[lang] ?? labels?.en ?? labels?.ar ?? fallback;
  const verbLabel = (key?: string) =>
    key ? pick(catalog.data?.verbs?.[key], VERB_FALLBACK[key]?.[lang as "ar" | "en"] ?? key) : "";
  const resourceLabel = (key: string) => pick(catalog.data?.resources?.[key], key);

  const rows = useMemo<Row[]>(() => {
    const byScope = new Map((usage.data?.usage ?? []).map((item) => [item.scope, item]));
    return (catalog.data?.areas ?? []).flatMap((item) =>
      item.scopes.map((option) => ({
        ...option,
        area: item.area,
        areaLabel: pick(item.label, item.area),
        usage: byScope.get(option.scope),
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pick` only reads `lang`
  }, [catalog.data, usage.data, lang]);

  /** Only `*` grants it: no team or policy holds this action yet. */
  const superOnly = (row: Row) => (row.usage?.policies ?? []).every((policy) => policy.via === "super");
  const verbsInUse = useMemo(() => [...new Set(rows.map((row) => row.verb).filter(Boolean))] as string[], [rows]);

  const filtered = rows.filter((row) => {
    if (area !== ALL && row.area !== area) return false;
    if (verb !== ALL && row.verb !== verb) return false;
    if (held === "held" && (!usage.data || superOnly(row))) return false;
    if (held === "unused" && (!usage.data || !superOnly(row))) return false;
    if (search) {
      const needle = search.trim().toLowerCase();
      const haystack = [
        row.scope,
        row.label.ar,
        row.label.en,
        row.areaLabel,
        ...(row.resources ?? []).map(resourceLabel),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });

  const columns: Column<Row>[] = [
    {
      key: "action",
      header: t("الإجراء", "Action"),
      sortable: true,
      sortValue: (row) => pick(row.label, row.scope),
      exportValue: (row) => pick(row.label, row.scope),
      cell: (row) => (
        <span>
          <span className="ma-cell-main">
            <span className={`ma-badge ${VERB_TONE[row.verb ?? ""] ?? ""}`}>{verbLabel(row.verb)}</span>{" "}
            {pick(row.label, row.scope)}
          </span>
          <span className="ma-cell-sub" dir="ltr">{row.scope}</span>
        </span>
      ),
    },
    {
      key: "area",
      header: t("القسم", "Area"),
      sortable: true,
      sortValue: (row) => row.areaLabel,
      exportValue: (row) => row.areaLabel,
      cell: (row) => row.areaLabel,
    },
    {
      key: "resources",
      header: t("يعمل على", "Works on"),
      exportValue: (row) => (row.resources ?? []).map(resourceLabel).join("، "),
      cell: (row) =>
        row.implies?.length ? (
          <span className="ma-cell-sub">
            {t("يشمل: ", "Includes: ")}
            {row.implies.map((scope) => verbLabel(rows.find((item) => item.scope === scope)?.verb)).join(" · ")}
          </span>
        ) : (
          <span className="ma-scope-chips">
            {(row.resources ?? []).map((key) => (
              <span key={key} className="ma-chip">{resourceLabel(key)}</span>
            ))}
          </span>
        ),
    },
    {
      key: "pages",
      header: t("الصفحات", "Pages"),
      exportValue: (row) => (row.pages ?? []).map((key) => pick(catalog.data?.pages?.[key]?.label, key)).join("، "),
      cell: (row) => (
        <span className="ma-scope-chips">
          {(row.pages ?? []).map((key) => {
            const page = catalog.data?.pages?.[key];
            return page ? (
              <Link key={key} to={page.path} className="ma-chip">{pick(page.label, key)}</Link>
            ) : null;
          })}
        </span>
      ),
    },
    {
      key: "policies",
      header: t("السياسات", "Policies"),
      sortable: true,
      sortValue: (row) => row.usage?.policies.length ?? 0,
      exportValue: (row) => (row.usage?.policies ?? []).map((policy) => policy.name).join(", "),
      cell: (row) => {
        const policies = row.usage?.policies ?? [];
        if (usage.isLoading) return "…";
        if (!policies.length) return <span className="ma-cell-sub">{t("لا شيء", "None")}</span>;
        return (
          <span className="ma-scope-chips">
            {policies.slice(0, HOLDERS_SHOWN).map((policy) => (
              <span
                key={policy.policy_id}
                className="ma-chip"
                title={
                  policy.via === "super"
                    ? t("صلاحية كاملة (*)", "Full access (*)")
                    : policy.via === "umbrella"
                      ? t("عبر «كل التعديلات»", "Through “All edits”")
                      : policy.code
                }
              >
                {policy.name}
                {policy.via === "direct" ? null : (
                  <span className="ma-cell-sub" style={{ display: "inline", marginInlineStart: 4 }}>
                    {policy.via === "super" ? "(*)" : t("(كل التعديلات)", "(all edits)")}
                  </span>
                )}
              </span>
            ))}
            {policies.length > HOLDERS_SHOWN ? (
              <span className="ma-cell-sub">+{policies.length - HOLDERS_SHOWN}</span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: "admins",
      header: t("المسؤولون", "Admins"),
      sortable: true,
      sortValue: (row) => row.usage?.admins.length ?? 0,
      exportKind: "number",
      exportValue: (row) => row.usage?.admins.length ?? 0,
      cell: (row) => {
        const admins = row.usage?.admins ?? [];
        if (usage.isLoading) return "…";
        if (!admins.length) return <span className="ma-cell-sub">0</span>;
        return (
          <span>
            <span className="ma-cell-main">{admins.length}</span>
            <span className="ma-cell-sub">
              {admins.slice(0, HOLDERS_SHOWN).map((admin, index) => (
                <span key={admin.admin_user_id}>
                  {index ? t("، ", ", ") : ""}
                  <Link to={`/access/users/${admin.admin_user_id}`}>{admin.full_name || admin.email}</Link>
                </span>
              ))}
              {admins.length > HOLDERS_SHOWN ? ` +${admins.length - HOLDERS_SHOWN}` : ""}
            </span>
          </span>
        );
      },
    },
  ];

  if (catalog.isLoading) return <Loading />;
  if (catalog.error) return <ErrorAlert error={catalog.error} />;

  const unused = usage.data ? rows.filter(superOnly).length : 0;

  return (
    <div>
      <PageHead
        title={t("الإجراءات والصلاحيات", "Actions & permissions")}
        sub={t(
          "كل إجراء يمكن منحه: ماذا يفعل، وعلى أي سجلات يعمل، وأي صفحات يفتحها، ومن يملكه الآن. امنح الإجراءات من السياسات أو من صفحة المستخدم.",
          "Every action you can grant: what it does, the records it works on, the pages it opens and who holds it now. Grant actions from a policy or a user's page.",
        )}
      />
      <div className="ma-kpis ma-section-gap">
        <Kpi label={t("الإجراءات", "Actions")} value={rows.length} />
        <Kpi label={t("السياسات", "Policies")} value={usage.data?.policies_total ?? "…"} />
        <Kpi label={t("المسؤولون النشطون", "Active admins")} value={usage.data?.admins_total ?? "…"} />
        <Kpi label={t("للمسؤول العام فقط", "Super admins only")} value={usage.data ? unused : "…"} />
      </div>
      {usage.error ? <ErrorAlert error={usage.error} title={t("تعذّر تحميل من يملك الإجراءات", "Could not load who holds each action")} /> : null}
      <Card flush>
        <DataTable
          columns={columns}
          rows={filtered}
          empty={t("لا إجراءات تطابق التصفية.", "No actions match the filters.")}
          exportConfig={{ filename: "admin-actions", title: t("الإجراءات والصلاحيات", "Actions & permissions") }}
          toolbar={
            <>
              <input
                type="search"
                className="ma-input ma-input--sm"
                placeholder={t("ابحث عن إجراء أو سجل…", "Search an action or record…")}
                aria-label={t("بحث", "Search")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <SelectField
                label={t("القسم", "Area")}
                value={area}
                onChange={setArea}
                options={[
                  { value: ALL, label: t("كل الأقسام", "All areas") },
                  ...(catalog.data?.areas ?? []).map((item) => ({ value: item.area, label: pick(item.label, item.area) })),
                ]}
              />
              <SelectField
                label={t("الفعل", "Verb")}
                value={verb}
                onChange={setVerb}
                options={[
                  { value: ALL, label: t("كل الأفعال", "All verbs") },
                  ...verbsInUse.map((key) => ({ value: key, label: verbLabel(key) })),
                ]}
              />
              <SelectField
                label={t("الاستخدام", "Usage")}
                value={held}
                onChange={setHeld}
                options={[
                  { value: ALL, label: t("كل الحالات", "Any usage") },
                  { value: "held", label: t("ممنوحة لفريق أو سياسة", "Granted by a policy") },
                  { value: "unused", label: t("للمسؤول العام فقط", "Super admins only") },
                ]}
              />
            </>
          }
        />
      </Card>
    </div>
  );
}
