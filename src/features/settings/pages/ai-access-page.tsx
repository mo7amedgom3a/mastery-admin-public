import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  adminAiEmailCodeError,
  adminAiKeys,
  adminAiQueries,
  createAdminAiToken,
  revokeAdminAiGrant,
  revokeAdminAiToken,
  type AdminAiConnection,
  type AdminAiGrant,
  type AdminAiScopeGroup,
  type AdminAiToken,
  type AdminAiTokenCreated,
  type AdminAiTokenInput,
} from "@/lib/api";
import { useAdminAuth } from "@/lib/auth/store";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, Dl, ErrorAlert, Field, Loading, PageHead, type BadgeDef } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";

import { EmailCodeStep } from "../components/email-code-step";
import { AdminAiAccessPanel } from "../components/admin-ai-access-panel";

const STATUS: Record<string, BadgeDef> = {
  active: { label: { ar: "فعّال", en: "Active" }, tone: "success" },
  expired: { label: { ar: "منتهي", en: "Expired" }, tone: "neutral" },
  revoked: { label: { ar: "مُبطل", en: "Revoked" }, tone: "danger" },
};

const FULL_ACCESS_BADGE: BadgeDef = { label: { ar: "وصول كامل", en: "Full access" }, tone: "warning" };
const NEVER_BADGE: BadgeDef = { label: { ar: "بلا انتهاء", en: "Never expires" }, tone: "info" };

const CAPABILITY_LABEL: Record<string, { ar: string; en: string }> = {
  publish: { ar: "النشر والتفعيل (مرئي للعملاء)", en: "Publish & activate (customer-visible)" },
  destructive: { ar: "الأرشفة والحذف الناعم وإنهاء الوصول", en: "Archive, soft-delete, end access" },
  finance: { ar: "الأسعار والقسائم والاستردادات والمدفوعات", en: "Prices, vouchers, refunds, payouts" },
};

const GROUP_LABEL: Record<string, { ar: string; en: string }> = {
  admin: { ar: "المعلومات العامة", en: "Discovery" },
  analytics: { ar: "التحليلات", en: "Analytics" },
  audit: { ar: "سجل التدقيق", en: "Audit log" },
  bundles: { ar: "الحزم", en: "Bundles" },
  catalog: { ar: "الكتالوج والمناهج", en: "Catalog & curriculum" },
  certificates: { ar: "الشهادات", en: "Certificates" },
  curriculum: { ar: "الوحدات والدروس", en: "Units & lessons" },
  customers: { ar: "العملاء", en: "Customers" },
  live_diploma: { ar: "الدبلومات المباشرة", en: "Live diplomas" },
  orders: { ar: "الطلبات", en: "Orders" },
  payments: { ar: "المدفوعات", en: "Payments" },
  pricing: { ar: "التسعير", en: "Pricing" },
  promotions: { ar: "الكوبونات", en: "Coupons" },
  refunds: { ar: "الاستردادات", en: "Refunds" },
  reports: { ar: "التقارير", en: "Reports" },
  studio: { ar: "صفحات المنتجات", en: "Product pages" },
  subscriptions: { ar: "الاشتراكات", en: "Subscriptions" },
  support: { ar: "الدعم", en: "Support" },
  vouchers: { ar: "القسائم", en: "Vouchers" },
  webhooks: { ar: "الويبهوك", en: "Webhooks" },
};

function CopyBlock({ label, value }: { label: string; value: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div className="ma-field" style={{ gap: 4 }}>
      <div className="ma-cell-flex" style={{ justifyContent: "space-between", gap: 8 }}>
        <span className="ma-label">{label}</span>
        <Button
          sm
          kind="ghost"
          icon={copied ? "check" : "copy"}
          label={copied ? t("تم النسخ", "Copied") : t("نسخ", "Copy")}
          onClick={() => {
            void navigator.clipboard?.writeText(value);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
          }}
        />
      </div>
      <pre dir="ltr" style={{ margin: 0, fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-all", background: "var(--fill-soft)", padding: "var(--space-2)", borderRadius: "var(--radius-control)" }}>{value}</pre>
    </div>
  );
}

function scopeLabel(catalog: AdminAiScopeGroup[], scope: string): { ar: string; en: string } {
  for (const group of catalog) {
    const found = (group.scopes ?? []).find((row) => row.scope === scope);
    if (found?.label) return found.label;
  }
  return { ar: scope, en: scope };
}

/**
 * Settings → AI access: personal tokens for the Mastery admin MCP server (`/mcp/admin`).
 *
 * A token can only do the intersection of its scopes and the admin's, plus the capabilities and tool
 * areas ticked here. Lifecycle, destructive and financial actions also need a dry-run confirm; hard
 * deletes are never exposed over MCP (use the dashboard for those).
 */
export function AiAccessPage() {
  const t = useT();
  const queryClient = useQueryClient();
  const adminScopes = useAdminAuth((state) => state.admin?.scopes ?? []);
  const connection = useQuery(adminAiQueries.connection());
  const tokens = useQuery(adminAiQueries.tokens());
  const grants = useQuery({ ...adminAiQueries.grants(), enabled: !!connection.data?.oauth_enabled });
  const canFull = !!connection.data?.can_full_access;
  const canNever = !!connection.data?.can_never_expire;

  const held = useMemo(() => new Set(adminScopes), [adminScopes]);
  const offeredScopes = useMemo(
    () => (connection.data?.token_scopes ?? []).filter((scope) => held.has(scope) || adminScopes.includes("*")),
    [connection.data, held, adminScopes],
  );

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [pickedScopes, setPickedScopes] = useState<string[]>([]);
  const [pickedCapabilities, setPickedCapabilities] = useState<string[]>([]);
  const [pickedGroups, setPickedGroups] = useState<string[]>([]);
  const [days, setDays] = useState("30");
  const [fullAccess, setFullAccess] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [created, setCreated] = useState<AdminAiTokenCreated | null>(null);
  const [revoking, setRevoking] = useState<AdminAiToken | null>(null);
  const [disconnecting, setDisconnecting] = useState<AdminAiGrant | null>(null);

  // SEC-04: full access or no end date needs an emailed code.
  const needsEmailCode = fullAccess || days === "never";
  const isSuper = adminScopes.includes("*");
  const refresh = () => queryClient.invalidateQueries({ queryKey: adminAiKeys.tokens() });
  const create = useMutation({
    mutationFn: () => createAdminAiToken({
      name: name.trim(),
      scopes: fullAccess ? [] : pickedScopes.filter((scope) => offeredScopes.includes(scope)),
      capabilities: (fullAccess ? [] : pickedCapabilities) as NonNullable<AdminAiTokenInput["capabilities"]>,
      groups: fullAccess ? [] : pickedGroups,
      days: days === "never" ? null : Number(days),
      never_expires: days === "never",
      full_access: fullAccess,
      email_code: needsEmailCode ? emailCode : null,
    }),
    onSuccess: (token) => {
      setCreating(false);
      setName("");
      setFullAccess(false);
      setEmailCode("");
      setDays("30");
      setPickedScopes([]);
      setPickedCapabilities([]);
      setPickedGroups([]);
      setCreated(token);
      void refresh();
    },
  });
  const disconnect = useMutation({
    mutationFn: (grant: AdminAiGrant) => revokeAdminAiGrant(grant.grant_id),
    onSuccess: () => {
      setDisconnecting(null);
      toast.success(t("فُصل التطبيق؛ يتوقف عند الطلب التالي", "App disconnected; it stops on the next request"));
      void queryClient.invalidateQueries({ queryKey: adminAiKeys.grants() });
    },
  });
  const revoke = useMutation({
    mutationFn: (token: AdminAiToken) => revokeAdminAiToken(token.token_id),
    onSuccess: () => {
      setRevoking(null);
      toast.success(t("أُبطل الرمز؛ يتوقف عند الطلب التالي", "Token revoked; it stops working on the next request"));
      void refresh();
    },
  });

  const columns: Column<AdminAiToken>[] = [
    {
      key: "name",
      header: t("الاسم", "Name"),
      exportValue: (row) => row.name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.name}</span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.token_prefix}…</bdi></span>
        </span>
      ),
    },
    {
      key: "scopes",
      header: t("الصلاحيات", "Scopes"),
      exportValue: (row) => row.scopes.join(", "),
      cell: (row) => (row.full_access || row.scopes.includes("*") ? <Badge def={FULL_ACCESS_BADGE} /> : (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.scopes.map((scope) => (
            <Badge key={scope} def={{ label: scopeLabel(connection.data?.scope_catalog ?? [], scope), tone: "neutral" }} />
          ))}
        </span>
      )),
    },
    {
      key: "capabilities",
      header: t("القدرات", "Capabilities"),
      exportValue: (row) => row.capabilities.join(", "),
      cell: (row) => (row.capabilities.length ? (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.capabilities.map((capability) => (
            <Badge key={capability} def={{ label: CAPABILITY_LABEL[capability] ?? { ar: capability, en: capability }, tone: "warning" }} />
          ))}
        </span>
      ) : <span className="ma-help">{t("قراءة/تعديل مسودات فقط", "Read/draft edits only")}</span>),
    },
    {
      key: "groups",
      header: t("المجالات", "Areas"),
      exportable: false,
      cell: (row) => (row.groups.length ? (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.groups.map((group) => (
            <Badge key={group} def={{ label: GROUP_LABEL[group] ?? { ar: group, en: group }, tone: "info" }} />
          ))}
        </span>
      ) : <span className="ma-help">{t("كل المجالات", "All areas")}</span>),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={STATUS[row.status]} /> },
    {
      key: "used",
      header: t("آخر استخدام", "Last used"),
      exportKind: "datetime",
      exportValue: (row) => row.last_used_at ?? null,
      cell: (row) => (row.last_used_at ? (
        <span>
          {formatDateTime(row.last_used_at)}
          {row.last_client ? <span className="ma-cell-sub"><bdi>{row.last_client}</bdi></span> : null}
        </span>
      ) : <span className="ma-help">{t("لم يُستخدم", "Never")}</span>),
    },
    {
      key: "expires",
      header: t("ينتهي", "Expires"),
      exportKind: "datetime",
      exportValue: (row) => row.expires_at ?? null,
      cell: (row) => (row.expires_at ? formatDateTime(row.expires_at) : <Badge def={NEVER_BADGE} />),
    },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (row.status === "active" ? <Button sm kind="ghost" label={t("إبطال", "Revoke")} onClick={() => setRevoking(row)} /> : null),
    },
  ];

  const grantColumns: Column<AdminAiGrant>[] = [
    {
      key: "app",
      header: t("التطبيق", "App"),
      exportValue: (row) => row.client_name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.client_name}</span>
          <span className="ma-cell-sub">{t("مرتبط ", "Connected ")}{formatDateTime(row.created_at)}</span>
        </span>
      ),
    },
    {
      key: "access",
      header: t("الوصول", "Access"),
      exportValue: (row) => (row.full_access ? "*" : row.scopes.join(", ")),
      cell: (row) => (row.full_access ? <Badge def={FULL_ACCESS_BADGE} /> : (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.scopes.slice(0, 6).map((scope) => (
            <Badge key={scope} def={{ label: scopeLabel(connection.data?.scope_catalog ?? [], scope), tone: "neutral" }} />
          ))}
          {row.scopes.length > 6 ? <span className="ma-help">+{row.scopes.length - 6}</span> : null}
          {row.capabilities.map((capability) => (
            <Badge key={capability} def={{ label: CAPABILITY_LABEL[capability] ?? { ar: capability, en: capability }, tone: "warning" }} />
          ))}
        </span>
      )),
    },
    {
      key: "term",
      header: t("المدة", "Term"),
      exportable: false,
      cell: (row) => (row.never_expires ? <Badge def={NEVER_BADGE} /> : <span className="ma-help">{t("يتجدد ٣٠ يومًا", "Renews for 30 days")}</span>),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={STATUS[row.status]} /> },
    {
      key: "used",
      header: t("آخر استخدام", "Last used"),
      exportKind: "datetime",
      exportValue: (row) => row.last_used_at ?? null,
      cell: (row) => (row.last_used_at ? formatDateTime(row.last_used_at) : <span className="ma-help">{t("لم يُستخدم", "Never")}</span>),
    },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (row.status === "active" ? <Button sm kind="ghost" label={t("فصل", "Disconnect")} onClick={() => setDisconnecting(row)} /> : null),
    },
  ];

  const scopeGroups: AdminAiScopeGroup[] = (connection.data?.scope_catalog ?? [])
    .map((group) => ({ ...group, scopes: (group.scopes ?? []).filter((row) => offeredScopes.includes(row.scope)) }))
    .filter((group) => (group.scopes ?? []).length > 0);
  const capabilities = connection.data?.capabilities ?? [];
  const groups = connection.data?.groups ?? [];

  return (
    <>
      <PageHead
        title={t("وصول الذكاء الاصطناعي", "AI access")}
        sub={t(
          "اربط عملاء الذكاء الاصطناعي بعمليات الإدارة عبر MCP باسمك. لا يتجاوز أي رمز صلاحياتك، والنشر والحذف والمال يحتاج قدرات صريحة وتأكيدًا خطوتين. لا توجد حذف نهائي عبر MCP.",
          "Connect AI clients to the admin operations over MCP as you. No token exceeds your scopes; publishing, deletion and money need explicit capabilities and a two-step confirmation. There is no hard delete over MCP.",
        )}
        actions={
          <Button
            kind="primary"
            icon="plus"
            label={t("رمز جديد", "New token")}
            disabled={!offeredScopes.length}
            onClick={() => {
              setCreating(true);
              setPickedScopes(offeredScopes.filter((scope) => scope.endsWith(":read")).slice(0, 3));
            }}
          />
        }
      />

      {connection.data && !connection.data.enabled ? (
        <Alert kind="warning" title={t("خادم MCP غير مفعّل في هذه البيئة", "The MCP endpoint is not enabled in this environment")}>
          {t(
            "فعّله بالمتغير MASTERY_MCP_ENABLED=true في الخادم. يمكنك إنشاء الرموز مسبقًا.",
            "Enable it with MASTERY_MCP_ENABLED=true on the API. You can create tokens beforehand.",
          )}
        </Alert>
      ) : null}

      {connection.error ? <ErrorAlert error={connection.error} /> : null}
      {connection.data ? (
        <Card title={t("الاتصال", "Connect a client")}>
          <Dl rows={[[t("عنوان MCP", "MCP URL"), <bdi key="url" dir="ltr">{connection.data.mcp_url}</bdi>]]} />
          <div className="ma-field" style={{ gap: "var(--space-3)", marginBlockStart: "var(--space-3)" }}>
            <CopyBlock label="Claude Code" value={connection.data.claude_code} />
            <CopyBlock
              label={t("Cursor / VS Code / عملاء mcp.json", "Cursor / VS Code / mcp.json clients")}
              value={JSON.stringify(connection.data.mcp_json, null, 2)}
            />
            <p className="ma-help" style={{ margin: 0 }}>
              {t("ضع الرمز في المتغير MASTERY_ADMIN_TOKEN.", "Put the token in MASTERY_ADMIN_TOKEN.")}
            </p>
          </div>
        </Card>
      ) : null}

      {connection.data?.oauth_enabled ? (
        <Card title={t("Claude.ai و ChatGPT (بدون رمز)", "Claude.ai and ChatGPT (no token)")}>
          <CopyBlock label={t("عنوان الموصّل", "Connector URL")} value={connection.data.connector_url || connection.data.mcp_url} />
          <ol className="ma-help" style={{ margin: "var(--space-3) 0 0", paddingInlineStart: "1.2em", display: "grid", gap: 6 }}>
            <li>{t("Claude: الإعدادات ← الموصّلات ← إضافة موصّل مخصص، والصق العنوان.", "Claude: Settings → Connectors → Add custom connector, paste the URL.")}</li>
            <li>{t("ChatGPT: الإعدادات ← التطبيقات والموصّلات ← إنشاء (وضع المطوّر)، والصق العنوان واختر OAuth.", "ChatGPT: Settings → Apps & Connectors → Create (developer mode), paste the URL, choose OAuth.")}</li>
            <li>{t("تفتح صفحة موافقة هنا: اختر الصلاحيات، أو «وصول كامل» و«بلا انتهاء» إن كنت تملكهما.", "A consent page opens here: pick the scopes, or “Full access” and “Never expires” if you hold them.")}</li>
          </ol>
        </Card>
      ) : null}

      {grants.data ? (
        <Card title={t("التطبيقات المرتبطة", "Connected apps")} flush>
          <DataTable columns={grantColumns} rows={grants.data} empty={t("لا تطبيقات مرتبطة بعد.", "No connected apps yet.")} />
        </Card>
      ) : null}
      {grants.error ? <ErrorAlert error={grants.error} /> : null}

      <Card title={t("قواعد الأمان", "Safety rules")}>
        <ul className="ma-help" style={{ margin: 0, paddingInlineStart: "1.2em", display: "grid", gap: 6 }}>
          <li>{t("القدرات (publish / destructive / finance) ليست صلاحيات IAM: تُمنح للرمز فقط وتُفعّل بالسماح في الخادم.", "Capabilities (publish / destructive / finance) are not IAM scopes: they are granted to the token only and enabled by the server allowlist.")}</li>
          <li>{t("كل عملية نشر أو حذف ناعم أو مالية خطوتان: تجربة (dry-run) تعيد رمز تأكيد صالحًا ٥ دقائق.", "Every publish, soft-delete or financial action is two steps: a dry run returns a confirm token valid for 5 minutes.")}</li>
          <li>{t("لا يوجد حذف نهائي عبر MCP: الوحدات والدروس والأفواج والجلسات والمقالات تُحذف من لوحة التحكم فقط.", "No hard delete over MCP: units, lessons, cohorts, sessions and posts are deleted from the dashboard only.")}</li>
          <li>{t("البيانات القديمة (source = legacy) للقراءة فقط.", "Legacy rows (source = legacy) are read-only.")}</li>
        </ul>
      </Card>

      {tokens.error ? <ErrorAlert error={tokens.error} /> : null}
      {tokens.isLoading ? <Loading /> : null}
      {tokens.data ? (
        <Card title={t("رموزك", "Your tokens")} flush>
          <DataTable columns={columns} rows={tokens.data} empty={t("لا رموز بعد.", "No tokens yet.")} />
        </Card>
      ) : null}

      <Modal
        open={creating}
        onOpenChange={setCreating}
        title={t("رمز جديد", "New token")}
        description={t("يظهر السر مرة واحدة فقط بعد الإنشاء.", "The secret is shown once, right after creation.")}
        footer={
          <>
            <Button kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setCreating(false)} />
            <Button
              kind="primary"
              label={create.isPending ? t("جارٍ الإنشاء…", "Creating…") : t("إنشاء", "Create")}
              disabled={
                create.isPending ||
                !name.trim() ||
                (needsEmailCode && !emailCode) ||
                (!fullAccess && !pickedScopes.some((scope) => offeredScopes.includes(scope)))
              }
              onClick={() => create.mutate()}
            />
          </>
        }
      >
        <Field
          id="token-name"
          label={t("الاسم", "Name")}
          value={name}
          onChange={setName}
          hint={t("أين سيُستخدم، مثل: Claude Code · حاسوبي", "Where it will be used, e.g. Claude Code · laptop")}
        />

        {canFull ? (
          <label className="ma-check" style={{ gap: 6 }}>
            <input type="checkbox" checked={fullAccess} onChange={(event) => setFullAccess(event.target.checked)} />
            <span>
              <strong>{t("وصول كامل", "Full access")}</strong>
              <span className="ma-cell-sub">
                {t(
                  "كل صلاحياتك الحالية وكل القدرات (نشر، حذف ناعم، مالية). تبقى العمليات الحساسة بخطوتي تجربة ثم تأكيد.",
                  "All your current permissions and every capability (publish, soft-delete, finance). Sensitive actions still need a dry run, then a confirmation.",
                )}
              </span>
            </span>
          </label>
        ) : null}
        {fullAccess ? (
          <Alert kind="warning" title={t("رمز بصلاحيات كاملة", "A full-access token")}>
            {t("يعمل بكل ما تستطيع فعله. احفظه كما تحفظ كلمة مرورك، وأبطله فور عدم الحاجة.", "It can do everything you can. Guard it like your password and revoke it when no longer needed.")}
          </Alert>
        ) : null}

        <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }} hidden={fullAccess}>
          <legend className="ma-label">{t("الصلاحيات", "Scopes")}</legend>
          {scopeGroups.map((group) => (
            <div key={group.area} style={{ display: "grid", gap: 4 }}>
              <span className="ma-cell-sub">{t(group.label?.ar ?? group.area, group.label?.en ?? group.area)}</span>
              {(group.scopes ?? []).map((row) => (
                <label key={row.scope} className="ma-check" style={{ gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={pickedScopes.includes(row.scope)}
                    onChange={(event) => setPickedScopes((current) =>
                      event.target.checked ? [...current, row.scope] : current.filter((scope) => scope !== row.scope))}
                  />
                  {t(row.label?.ar ?? row.scope, row.label?.en ?? row.scope)}
                </label>
              ))}
            </div>
          ))}
        </fieldset>

        {capabilities.length && !fullAccess ? (
          <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
            <legend className="ma-label">{t("القدرات الإضافية", "Extra capabilities")}</legend>
            {capabilities.map((capability) => (
              <label key={capability} className="ma-check" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={pickedCapabilities.includes(capability)}
                  onChange={(event) => setPickedCapabilities((current) =>
                    event.target.checked ? [...current, capability] : current.filter((code) => code !== capability))}
                />
                {t(CAPABILITY_LABEL[capability]?.ar ?? capability, CAPABILITY_LABEL[capability]?.en ?? capability)}
              </label>
            ))}
          </fieldset>
        ) : null}

        {groups.length && !fullAccess ? (
          <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
            <legend className="ma-label">{t("المجالات (فارغ = كل ما تسمح به الصلاحيات)", "Areas (empty = all your scopes allow)")}</legend>
            <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
              {groups.map((group) => (
                <label key={group} className="ma-check" style={{ gap: 4 }}>
                  <input
                    type="checkbox"
                    checked={pickedGroups.includes(group)}
                    onChange={(event) => setPickedGroups((current) =>
                      event.target.checked ? [...current, group] : current.filter((code) => code !== group))}
                  />
                  {t(GROUP_LABEL[group]?.ar ?? group, GROUP_LABEL[group]?.en ?? group)}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <Field
          id="token-days"
          label={t("المدة", "Expires after")}
          value={days}
          onChange={setDays}
          options={[
            ["7", t("7 أيام", "7 days")],
            ["30", t("30 يومًا", "30 days")],
            ["60", t("60 يومًا", "60 days")],
            ["90", t("90 يومًا", "90 days")],
            ...(canNever ? [["never", t("بلا انتهاء", "Never expires")] as [string, string]] : []),
          ]}
        />
        {needsEmailCode ? (
          <EmailCodeStep id="token-email-code" code={emailCode} onCodeChange={setEmailCode} submitError={create.error} disabled={create.isPending} />
        ) : null}
        {create.error && !adminAiEmailCodeError(create.error) ? <ErrorAlert error={create.error} /> : null}
      </Modal>

      <Modal
        open={!!created}
        onOpenChange={(value) => (value ? null : setCreated(null))}
        title={t("انسخ الرمز الآن", "Copy the token now")}
        description={t("لن يظهر مرة أخرى. خزّنه في إعدادات عميل الذكاء الاصطناعي فقط.", "It will not be shown again. Store it only in the AI client's settings.")}
        footer={<Button kind="primary" label={t("تم", "Done")} onClick={() => setCreated(null)} />}
      >
        {created ? <CopyBlock label={created.name} value={created.secret} /> : null}
      </Modal>

      <ConfirmModal
        open={!!revoking}
        onOpenChange={(value) => (value ? null : setRevoking(null))}
        title={t("إبطال الرمز", "Revoke token")}
        message={t(`سيتوقف «${revoking?.name ?? ""}» عن العمل فورًا.`, `“${revoking?.name ?? ""}” stops working immediately.`)}
        confirmLabel={t("إبطال الرمز", "Revoke")}
        tone="danger"
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking)}
      />
      {revoke.error ? <ErrorAlert error={revoke.error} /> : null}

      <ConfirmModal
        open={!!disconnecting}
        onOpenChange={(value) => (value ? null : setDisconnecting(null))}
        title={t("فصل التطبيق", "Disconnect app")}
        message={t(`سيتوقف «${disconnecting?.client_name ?? ""}» عن العمل فورًا.`, `“${disconnecting?.client_name ?? ""}” stops working immediately.`)}
        confirmLabel={t("فصل", "Disconnect")}
        tone="danger"
        loading={disconnect.isPending}
        onConfirm={() => disconnecting && disconnect.mutate(disconnecting)}
      />
      {disconnect.error ? <ErrorAlert error={disconnect.error} /> : null}

      {isSuper ? <AdminAiAccessPanel /> : null}
    </>
  );
}

export default AiAccessPage;
