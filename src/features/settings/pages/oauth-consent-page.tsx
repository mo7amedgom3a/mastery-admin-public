import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";

import { adminAiEmailCodeError, adminAiQueries, approveAdminAiOAuth, denyAdminAiOAuth } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { useAdminAuth } from "@/lib/auth/store";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, ErrorAlert, Loading } from "@/components/ui/kit";

import { TOKEN_SCOPE_LABEL } from "@/features/learning/labs/ai-model";
import { EmailCodeStep } from "@/features/settings/components/email-code-step";

const GROUPS_HINT_LIMIT = 40;

/**
 * `/oauth/consent?request=<id>`: an AI app (claude.ai, ChatGPT, Claude Desktop, VS Code…) asks to act
 * as the signed-in admin on one MCP endpoint: admin operations (`/mcp/admin`) or practice labs
 * (`/mcp`). The API's `/authorize` sends the browser here; approving returns it to the app with a
 * one-time code. Admins holding `admin:ai:full_access` / `admin:ai:no_expiry` (super admins) can grant
 * full access and a connection without an end date. Outside the shell, like the login page.
 */
export function OAuthConsentPage() {
  const t = useT();
  const [params] = useSearchParams();
  const requestId = params.get("request") ?? "";
  const admin = useAdminAuth((state) => state.admin);

  const request = useQuery({ ...adminAiQueries.oauthRequest(requestId), enabled: !!requestId });
  const data = request.data;
  const isAdminEndpoint = data?.resource_key === "admin";

  // null until the admin touches a control: defaults depend on the endpoint.
  const [touched, setPicked] = useState<string[] | null>(null);
  const [capabilities, setCapabilities] = useState<string[]>([]);
  const [fullAccess, setFullAccess] = useState(false);
  const [neverExpires, setNeverExpires] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  // SEC-04: full access or no end date needs an emailed code.
  const needsEmailCode = fullAccess || neverExpires;

  const defaults = useMemo(() => {
    if (!data) return [];
    const requested = data.requested_scopes.length ? data.requested_scopes : data.offered_scopes;
    // Admin operations: start read-only, the admin widens it on purpose.
    return isAdminEndpoint ? requested.filter((scope) => scope.endsWith(":read")) : requested;
  }, [data, isAdminEndpoint]);
  const picked = touched ?? defaults;

  const leave = (url: string) => {
    setLeaving(true);
    window.location.assign(url);
  };
  const approve = useMutation({
    mutationFn: () => approveAdminAiOAuth(requestId, {
      scopes: fullAccess ? [] : picked,
      capabilities: fullAccess ? [] : capabilities,
      full_access: fullAccess,
      never_expires: neverExpires,
      email_code: needsEmailCode ? emailCode : null,
    }),
    onSuccess: (decision) => leave(decision.redirect_to),
  });
  const deny = useMutation({ mutationFn: () => denyAdminAiOAuth(requestId), onSuccess: (decision) => leave(decision.redirect_to) });
  const busy = approve.isPending || deny.isPending || leaving;
  const expired = request.error instanceof ApiError && request.error.status === 404;
  const forbidden = request.error instanceof ApiError && request.error.status === 403;

  const label = (scope: string): string => {
    for (const group of data?.scope_catalog ?? []) {
      const found = (group.scopes ?? []).find((row) => row.scope === scope);
      if (found?.label) return t(found.label.ar, found.label.en);
    }
    const labs = TOKEN_SCOPE_LABEL[scope];
    return labs ? t(labs.ar, labs.en) : scope;
  };
  const toggle = (scope: string, on: boolean) => setPicked(on ? [...picked, scope] : picked.filter((s) => s !== scope));
  const groupedScopes = data?.scope_catalog?.length
    ? data.scope_catalog
        .map((group) => ({ ...group, scopes: (group.scopes ?? []).filter((row) => data.offered_scopes.includes(row.scope)) }))
        .filter((group) => group.scopes.length)
    : null;
  const target = data
    ? isAdminEndpoint ? t("عمليات الإدارة", "admin operations") : t("المختبرات التدريبية", "practice labs")
    : "";

  return (
    <main className="ma-login">
      <div className="ma-login__card" style={isAdminEndpoint ? { maxWidth: 640 } : undefined}>
        <header>
          <svg className="ma-logo" width="168" height="19" role="img" aria-label={t("ماستري أكاديمي", "Mastery Academy")}>
            <use href="#ma-logo" />
          </svg>
          <h1 className="ma-login__title">
            {data ? t(`ربط «${data.client_name}» بـ${target}`, `Connect “${data.client_name}” to ${target}`) : t("ربط تطبيق ذكاء اصطناعي", "Connect an AI app")}
          </h1>
          {data ? (
            <p className="ma-login__lead">
              {isAdminEndpoint
                ? t(
                    `سيتمكن «${data.client_name}» من تنفيذ عمليات الإدارة باسمك (${admin?.email ?? ""}) ضمن ما تختاره هنا وصلاحياتك الحالية فقط.`,
                    `“${data.client_name}” will run admin operations as you (${admin?.email ?? ""}), limited to what you pick here and your current permissions.`,
                  )
                : t(
                    `سيتمكن «${data.client_name}» من العمل على مسودات المختبرات باسمك (${admin?.email ?? ""}).`,
                    `“${data.client_name}” will be able to work on lab drafts as you (${admin?.email ?? ""}).`,
                  )}
            </p>
          ) : null}
        </header>

        {!requestId ? (
          <Alert kind="warning" title={t("رابط غير مكتمل", "Incomplete link")}>
            {t("ابدأ الربط من تطبيق الذكاء الاصطناعي.", "Start the connection from the AI app.")}
          </Alert>
        ) : request.isLoading ? (
          <Loading />
        ) : expired ? (
          <Alert kind="warning" title={t("انتهت صلاحية الطلب", "This request has expired")}>
            {t(
              "انتهت مهلة الطلب أو تمت الإجابة عليه. ابدأ الربط مرة أخرى من تطبيق الذكاء الاصطناعي.",
              "It timed out or was already answered. Start the connection again from the AI app.",
            )}
          </Alert>
        ) : forbidden ? (
          <Alert kind="warning" title={t("لا تملك صلاحية وصول الذكاء الاصطناعي", "You don't have AI access")}>
            {(request.error as ApiError).message}
          </Alert>
        ) : request.error ? (
          <ErrorAlert error={request.error} />
        ) : data ? (
          <div className="ma-form">
            <div className="ma-cell-flex" style={{ gap: 8, flexWrap: "wrap" }}>
              {data.verified ? (
                <Badge def={{ label: { ar: "منصة معروفة", en: "Known platform" }, tone: "success" }} />
              ) : data.redirect_kind === "loopback" ? (
                <Badge def={{ label: { ar: "تطبيق على هذا الجهاز", en: "App on this computer" }, tone: "info" }} />
              ) : (
                <Badge def={{ label: { ar: "غير موثّق", en: "Unverified" }, tone: "warning" }} />
              )}
              {data.already_connected ? <Badge def={{ label: { ar: "مرتبط مسبقًا", en: "Already connected" }, tone: "neutral" }} /> : null}
              <Badge def={{ label: { ar: data.resource_name, en: data.resource_name }, tone: "info" }} />
            </div>
            <p className="ma-help" style={{ margin: 0 }}>
              {t("بعد الموافقة ستعود إلى ", "After you answer you return to ")}
              <bdi dir="ltr"><strong>{data.redirect_host}</strong></bdi>
              {t(". تأكد أنه التطبيق الذي بدأت منه الربط.", ". Make sure that is the app you started from.")}
            </p>
            {!data.verified && data.redirect_kind !== "loopback" ? (
              <Alert kind="warning" title={t("تحقق قبل الموافقة", "Check before approving")}>
                {t("هذا العنوان ليس من المنصات المعروفة. لا توافق إن لم تبدأ هذا الربط بنفسك.", "This address is not a known platform. Don't approve unless you started this yourself.")}
              </Alert>
            ) : null}

            {data.can_full_access ? (
              <label className="ma-check" style={{ gap: 6 }}>
                <input type="checkbox" checked={fullAccess} disabled={busy} onChange={(event) => setFullAccess(event.target.checked)} />
                <span>
                  <strong>{t("وصول كامل", "Full access")}</strong>
                  <span className="ma-cell-sub">
                    {t(
                      "كل صلاحياتك الحالية وكل القدرات. تبقى العمليات الحساسة (نشر، حذف ناعم، مالية) بخطوتي تجربة ثم تأكيد.",
                      "All your current permissions and every capability. Sensitive actions (publish, soft-delete, finance) still need a dry run, then a confirmation.",
                    )}
                  </span>
                </span>
              </label>
            ) : null}

            {!fullAccess ? (
              <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
                <legend className="ma-label" style={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
                  <span>{t("ما يمكنه فعله", "What it can do")}</span>
                  {data.offered_scopes.length > 3 ? (
                    <span className="ma-cell-flex" style={{ gap: 4 }}>
                      <Button sm kind="ghost" label={t("القراءة فقط", "Read only")} disabled={busy}
                        onClick={() => setPicked(data.offered_scopes.filter((scope) => scope.endsWith(":read")))} />
                      <Button sm kind="ghost" label={t("الكل", "All")} disabled={busy} onClick={() => setPicked([...data.offered_scopes])} />
                    </span>
                  ) : null}
                </legend>
                <div style={{ display: "grid", gap: 8, maxHeight: data.offered_scopes.length > GROUPS_HINT_LIMIT ? 320 : undefined, overflowY: "auto" }}>
                  {groupedScopes
                    ? groupedScopes.map((group) => (
                        <div key={group.area} style={{ display: "grid", gap: 4 }}>
                          <span className="ma-cell-sub">{t(group.label?.ar ?? group.area, group.label?.en ?? group.area)}</span>
                          {group.scopes.map((row) => (
                            <label key={row.scope} className="ma-check" style={{ gap: 6 }}>
                              <input type="checkbox" checked={picked.includes(row.scope)} disabled={busy}
                                onChange={(event) => toggle(row.scope, event.target.checked)} />
                              {label(row.scope)}
                            </label>
                          ))}
                        </div>
                      ))
                    : data.offered_scopes.map((scope) => (
                        <label key={scope} className="ma-check" style={{ gap: 6 }}>
                          <input type="checkbox" checked={picked.includes(scope)} disabled={busy}
                            onChange={(event) => toggle(scope, event.target.checked)} />
                          {label(scope)}
                        </label>
                      ))}
                </div>
              </fieldset>
            ) : null}

            {!fullAccess && data.offered_capabilities.length ? (
              <fieldset className="ma-field" style={{ border: 0, padding: 0, margin: 0, gap: 6 }}>
                <legend className="ma-label">{t("قدرات حساسة (بخطوة تأكيد دائمًا)", "Sensitive capabilities (always confirmed)")}</legend>
                {data.offered_capabilities.map((capability) => {
                  const text = data.capability_labels[capability];
                  return (
                    <label key={capability} className="ma-check" style={{ gap: 6 }}>
                      <input type="checkbox" checked={capabilities.includes(capability)} disabled={busy}
                        onChange={(event) => setCapabilities((current) => event.target.checked ? [...current, capability] : current.filter((c) => c !== capability))} />
                      {text ? t(text.ar, text.en) : capability}
                    </label>
                  );
                })}
              </fieldset>
            ) : null}

            {data.can_never_expire ? (
              <label className="ma-check" style={{ gap: 6 }}>
                <input type="checkbox" checked={neverExpires} disabled={busy} onChange={(event) => setNeverExpires(event.target.checked)} />
                <span>
                  <strong>{t("بلا تاريخ انتهاء", "Never expires")}</strong>
                  <span className="ma-cell-sub">
                    {t("يبقى الاتصال حتى تفصله أنت من «وصول الذكاء الاصطناعي». بدونه يُطلب الربط من جديد بعد ٣٠ يومًا من عدم الاستخدام.", "The connection stays until you disconnect it in “AI access”. Without it, reconnecting is needed after 30 idle days.")}
                  </span>
                </span>
              </label>
            ) : null}

            {fullAccess ? (
              <Alert kind="warning" title={t("وصول كامل", "Full access")}>
                {t("سيعمل التطبيق بكل ما تستطيع فعله أنت. وافق فقط على تطبيق تثق به.", "The app will be able to do everything you can. Only approve an app you trust.")}
              </Alert>
            ) : !isAdminEndpoint ? (
              <p className="ma-help" style={{ margin: 0 }}>
                {t(
                  "لا يستطيع النشر أبدًا: يطلب النشر فقط وتعتمده أنت من لوحة الإدارة.",
                  "It can never publish: it only requests publication, which you approve in the dashboard.",
                )}
              </p>
            ) : null}

            {needsEmailCode ? (
              <EmailCodeStep id="consent-email-code" code={emailCode} onCodeChange={setEmailCode} submitError={approve.error} disabled={busy} />
            ) : null}
            {approve.error && !adminAiEmailCodeError(approve.error) ? <ErrorAlert error={approve.error} /> : null}
            {deny.error ? <ErrorAlert error={deny.error} /> : null}
            <div className="ma-cell-flex" style={{ gap: 8, justifyContent: "flex-end" }}>
              <Button kind="ghost" label={t("رفض", "Deny")} disabled={busy} onClick={() => deny.mutate()} />
              <Button
                kind="primary"
                label={leaving ? t("جارٍ العودة إلى التطبيق…", "Returning to the app…") : t("السماح والربط", "Allow & connect")}
                disabled={busy || (needsEmailCode && !emailCode) || (!fullAccess && !picked.length)}
                onClick={() => approve.mutate()}
              />
            </div>
          </div>
        ) : null}

        <p className="ma-help" style={{ marginBlockStart: "var(--space-4)", textAlign: "center" }}>
          <Link to={isAdminEndpoint || !data ? "/settings/ai" : "/learning/labs/ai"}>{t("إدارة التطبيقات المرتبطة", "Manage connected apps")}</Link>
        </p>
      </div>
    </main>
  );
}

export default OAuthConsentPage;
