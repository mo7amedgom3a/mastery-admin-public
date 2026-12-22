import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  accessQueries,
  adminAiKeys,
  adminAiQueries,
  revokeAllAdminAiAccess,
  revokeAnyAdminAiGrant,
  revokeAnyAdminAiToken,
  type AdminAiGrantOfAdmin,
  type AdminAiTokenOfAdmin,
} from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Button, Card, ErrorAlert, Field, Loading, type BadgeDef } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/confirm-modal";
import { DataTable, type Column } from "@/components/ui/data-table";
import { toast } from "@/components/ui/toast";

const STATUS: Record<string, BadgeDef> = {
  active: { label: { ar: "فعّال", en: "Active" }, tone: "success" },
  expired: { label: { ar: "منتهي", en: "Expired" }, tone: "neutral" },
  revoked: { label: { ar: "مُبطل", en: "Revoked" }, tone: "danger" },
};
const FULL_ACCESS_BADGE: BadgeDef = { label: { ar: "وصول كامل", en: "Full access" }, tone: "warning" };
const NEVER_BADGE: BadgeDef = { label: { ar: "بلا انتهاء", en: "Never expires" }, tone: "info" };

type Pending =
  | { kind: "token"; row: AdminAiTokenOfAdmin }
  | { kind: "grant"; row: AdminAiGrantOfAdmin }
  | { kind: "all"; adminUserId: string };

/**
 * Super admins (`*`) only (SEC-04): every admin's AI tokens and connected apps, with revoke, and "revoke all"
 * for one admin (raises their token epoch, so every older token and connection stops at once).
 */
export function AdminAiAccessPanel() {
  const t = useT();
  const queryClient = useQueryClient();
  const [adminUserId, setAdminUserId] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);

  const params = { admin_user_id: adminUserId || undefined, active_only: activeOnly };
  const overview = useQuery(adminAiQueries.adminAccess(params));
  const directory = useQuery({ ...accessQueries.directory(), staleTime: 5 * 60_000 });

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const admin of directory.data ?? []) map.set(admin.admin_user_id, admin.full_name || admin.email);
    return map;
  }, [directory.data]);
  const nameOf = (id: string) => names.get(id) ?? id.slice(0, 8);

  const done = (message: string) => {
    setPending(null);
    toast.success(message);
    void queryClient.invalidateQueries({ queryKey: adminAiKeys.all });
  };
  const revoke = useMutation({
    mutationFn: async (action: Pending) => {
      if (action.kind === "token") await revokeAnyAdminAiToken(action.row.token_id);
      else if (action.kind === "grant") await revokeAnyAdminAiGrant(action.row.grant_id);
      else await revokeAllAdminAiAccess(action.adminUserId);
      return action;
    },
    onSuccess: (action) =>
      done(
        action.kind === "all"
          ? t("أُنهي كل وصول الذكاء الاصطناعي لهذا المشرف", "Ended all of this admin's AI access")
          : action.kind === "grant"
            ? t("فُصل التطبيق", "App disconnected")
            : t("أُبطل الرمز", "Token revoked"),
      ),
  });

  const ownerCell = (id: string) => (
    <span>
      <span className="ma-cell-main">{nameOf(id)}</span>
      <Button sm kind="ghost" label={t("إنهاء كل وصوله", "Revoke all for this admin")} onClick={() => setPending({ kind: "all", adminUserId: id })} />
    </span>
  );

  const tokenColumns: Column<AdminAiTokenOfAdmin>[] = [
    { key: "owner", header: t("المشرف", "Admin"), exportValue: (row) => nameOf(row.admin_user_id), cell: (row) => ownerCell(row.admin_user_id) },
    {
      key: "name",
      header: t("الرمز", "Token"),
      exportValue: (row) => row.name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.name}</span>
          <span className="ma-cell-sub" dir="ltr"><bdi>{row.token_prefix}…</bdi></span>
        </span>
      ),
    },
    {
      key: "access",
      header: t("الوصول", "Access"),
      exportValue: (row) => (row.full_access ? "*" : row.scopes.join(", ")),
      cell: (row) => (row.full_access ? <Badge def={FULL_ACCESS_BADGE} /> : <span className="ma-help">{t(`${row.scopes.length} صلاحية`, `${row.scopes.length} scopes`)}</span>),
    },
    {
      key: "expires",
      header: t("ينتهي", "Expires"),
      exportKind: "datetime",
      exportValue: (row) => row.expires_at ?? null,
      cell: (row) => (row.expires_at ? formatDateTime(row.expires_at) : <Badge def={NEVER_BADGE} />),
    },
    {
      key: "used",
      header: t("آخر استخدام", "Last used"),
      exportKind: "datetime",
      exportValue: (row) => row.last_used_at ?? null,
      cell: (row) => (row.last_used_at ? formatDateTime(row.last_used_at) : <span className="ma-help">{t("لم يُستخدم", "Never")}</span>),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={STATUS[row.status]} /> },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (row.status === "active" ? <Button sm kind="ghost" label={t("إبطال", "Revoke")} onClick={() => setPending({ kind: "token", row })} /> : null),
    },
  ];

  const grantColumns: Column<AdminAiGrantOfAdmin>[] = [
    { key: "owner", header: t("المشرف", "Admin"), exportValue: (row) => nameOf(row.admin_user_id), cell: (row) => ownerCell(row.admin_user_id) },
    {
      key: "app",
      header: t("التطبيق", "App"),
      exportValue: (row) => row.client_name,
      cell: (row) => (
        <span>
          <span className="ma-cell-main">{row.client_name}</span>
          <span className="ma-cell-sub">{row.resource_key}</span>
        </span>
      ),
    },
    {
      key: "access",
      header: t("الوصول", "Access"),
      exportValue: (row) => (row.full_access ? "*" : row.scopes.join(", ")),
      cell: (row) => (
        <span className="ma-cell-flex" style={{ gap: 4, flexWrap: "wrap" }}>
          {row.full_access ? <Badge def={FULL_ACCESS_BADGE} /> : <span className="ma-help">{t(`${row.scopes.length} صلاحية`, `${row.scopes.length} scopes`)}</span>}
          {row.never_expires ? <Badge def={NEVER_BADGE} /> : null}
        </span>
      ),
    },
    {
      key: "used",
      header: t("آخر استخدام", "Last used"),
      exportKind: "datetime",
      exportValue: (row) => row.last_used_at ?? null,
      cell: (row) => (row.last_used_at ? formatDateTime(row.last_used_at) : <span className="ma-help">{t("لم يُستخدم", "Never")}</span>),
    },
    { key: "status", header: t("الحالة", "Status"), exportValue: (row) => row.status, cell: (row) => <Badge def={STATUS[row.status]} /> },
    {
      key: "actions",
      header: "",
      exportable: false,
      align: "end",
      cell: (row) => (row.status === "active" ? <Button sm kind="ghost" label={t("فصل", "Disconnect")} onClick={() => setPending({ kind: "grant", row })} /> : null),
    },
  ];

  const adminOptions: [string, string][] = [
    ["", t("كل المشرفين", "All admins")],
    ...(directory.data ?? []).map((admin) => [admin.admin_user_id, admin.full_name || admin.email] as [string, string]),
  ];

  const confirmText =
    pending?.kind === "all"
      ? t(
          `سيتوقف كل رمز وكل تطبيق مرتبط لـ«${nameOf(pending.adminUserId)}» فورًا، بما فيها ما لا يظهر هنا.`,
          `Every AI token and connected app of “${nameOf(pending.adminUserId)}” stops at once, including any not listed here.`,
        )
      : pending?.kind === "grant"
        ? t(`سيُفصل «${pending.row.client_name}» لـ«${nameOf(pending.row.admin_user_id)}».`, `“${pending.row.client_name}” of “${nameOf(pending.row.admin_user_id)}” is disconnected.`)
        : pending?.kind === "token"
          ? t(`سيتوقف «${pending.row.name}» لـ«${nameOf(pending.row.admin_user_id)}» فورًا.`, `“${pending.row.name}” of “${nameOf(pending.row.admin_user_id)}” stops working at once.`)
          : "";

  return (
    <>
      <Card
        title={t("وصول الذكاء الاصطناعي لكل المشرفين", "AI access of every admin")}
        actions={
          <span className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field id="ai-access-admin" label={t("المشرف", "Admin")} value={adminUserId} onChange={setAdminUserId} options={adminOptions} />
            <label className="ma-check" style={{ gap: 6 }}>
              <input type="checkbox" checked={activeOnly} onChange={(event) => setActiveOnly(event.target.checked)} />
              {t("الفعّالة فقط", "Active only")}
            </label>
            {adminUserId ? (
              <Button kind="danger" label={t("إنهاء كل وصول هذا المشرف", "Revoke all for this admin")} onClick={() => setPending({ kind: "all", adminUserId })} />
            ) : null}
          </span>
        }
      >
        <p className="ma-help" style={{ margin: 0 }}>
          {t(
            "للمشرف العام فقط. الإبطال فوري؛ «إنهاء كل الوصول» يوقف كل رموز المشرف وتطبيقاته المرتبطة دفعة واحدة.",
            "Super admins only. Revoking is immediate; “Revoke all” stops every token and connected app of that admin at once.",
          )}
        </p>
      </Card>
      {overview.error ? <ErrorAlert error={overview.error} /> : null}
      {overview.isLoading ? <Loading /> : null}
      {overview.data ? (
        <>
          <Card title={t("رموز المشرفين", "Admins' tokens")} flush>
            <DataTable columns={tokenColumns} rows={overview.data.tokens} empty={t("لا رموز.", "No tokens.")} />
          </Card>
          <Card title={t("تطبيقات المشرفين المرتبطة", "Admins' connected apps")} flush>
            <DataTable columns={grantColumns} rows={overview.data.grants} empty={t("لا تطبيقات مرتبطة.", "No connected apps.")} />
          </Card>
        </>
      ) : null}

      <ConfirmModal
        open={!!pending}
        onOpenChange={(value) => (value ? null : setPending(null))}
        title={pending?.kind === "all" ? t("إنهاء كل وصول الذكاء الاصطناعي", "Revoke all AI access") : pending?.kind === "grant" ? t("فصل التطبيق", "Disconnect app") : t("إبطال الرمز", "Revoke token")}
        message={confirmText}
        confirmLabel={pending?.kind === "all" ? t("إنهاء الكل", "Revoke all") : pending?.kind === "grant" ? t("فصل", "Disconnect") : t("إبطال", "Revoke")}
        tone="danger"
        loading={revoke.isPending}
        onConfirm={() => pending && revoke.mutate(pending)}
      />
      {revoke.error ? <ErrorAlert error={revoke.error} /> : null}
    </>
  );
}
