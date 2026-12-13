import { useState } from "react";

import { useAdminAuth } from "@/lib/auth/store";
import { useLang, useT } from "@/lib/i18n";
import { InfoHint } from "@/components/ui/info-hint";
import type { AdminScopeArea, AdminScopeCatalog, AdminScopeOption } from "@/lib/api";

import { VERB_FALLBACK, VERB_TONE } from "./verb-tone";

/**
 * Scope checkboxes grouped by area. Each row shows what the action does (verb chip), the records
 * it works on and the dashboard pages it opens, in the current language. A team lead only sees
 * scopes they already hold (plus the policy's current scopes when editing), matching the API
 * boundary.
 *
 * Umbrella `write` scopes ("All edits") imply the area's add / edit / delete scopes; ticking one
 * shows its fine scopes as covered.
 */
export function ScopePicker({
  areas,
  catalog,
  value,
  onChange,
}: {
  areas?: AdminScopeArea[];
  /** The full catalog, for verb / resource / page labels. Optional for older callers. */
  catalog?: AdminScopeCatalog;
  value: string[];
  onChange: (scopes: string[]) => void;
}) {
  const t = useT();
  const lang = useLang();
  const admin = useAdminAuth((state) => state.admin);
  const [verbFilter, setVerbFilter] = useState<string>("all");

  if (!areas) return <p className="ma-muted">{t("جارٍ تحميل الصلاحيات…", "Loading scopes…")}</p>;

  const pick = (label?: Record<string, string>, fallback = "") =>
    (label && (label[lang] ?? label.en ?? label.ar)) || fallback;
  const verbLabel = (verb: string) =>
    pick(catalog?.verbs?.[verb], lang === "ar" ? VERB_FALLBACK[verb]?.ar : VERB_FALLBACK[verb]?.en) || verb;
  const resourceLabel = (key: string) => pick(catalog?.resources?.[key], key);
  const pageLabel = (key: string) => pick(catalog?.pages?.[key]?.label, key);

  const allowed = admin?.scopes.includes("*")
    ? null
    : new Set([...(admin?.scopes ?? []), ...value]);
  const matchesVerb = (option: AdminScopeOption) =>
    verbFilter === "all" || (option.verb ?? "view") === verbFilter;
  const visible = areas
    .map((area) => ({
      ...area,
      scopes: area.scopes.filter(
        (option) => (!allowed || allowed.has(option.scope)) && matchesVerb(option),
      ),
    }))
    .filter((area) => area.scopes.length);

  // Fine scopes already granted through a ticked umbrella.
  const covered = new Set(
    areas.flatMap((area) => area.scopes)
      .filter((option) => value.includes(option.scope))
      .flatMap((option) => option.implies ?? []),
  );

  const toggle = (scope: string) =>
    onChange(value.includes(scope) ? value.filter((item) => item !== scope) : [...value, scope]);
  const setMany = (scopes: string[], on: boolean) =>
    onChange(on ? Array.from(new Set([...value, ...scopes])) : value.filter((item) => !scopes.includes(item)));

  const verbsPresent = Array.from(
    new Set(areas.flatMap((area) => area.scopes.map((option) => option.verb ?? "view"))),
  );

  return (
    <div className="ma-stack">
      <div className="ma-hintline">
        <InfoHint label={t("الصلاحيات", "Scopes")} title={t("الصلاحيات", "Scopes")}>
          {t(
            "كل صلاحية تسمح بعملية محددة (عرض، إضافة، تعديل، حذف، نشر…) على سجلات معيّنة، وتفتح صفحات محددة في اللوحة. «كل التعديلات» تشمل الإضافة والتعديل والحذف معًا. اجمع فقط ما يحتاجه الدور، ويمكن دائمًا إضافة سياسة أخرى لاحقًا.",
            "Each scope allows one action (view, add, edit, delete, publish…) on specific records and opens specific dashboard pages. “All edits” covers add, edit and delete together. Grant only what the role needs; more policies can be added later.",
          )}
        </InfoHint>
        <span className="ma-muted">{t("كيف أختار الصلاحيات؟", "How do I choose scopes?")}</span>
      </div>

      <div className="ma-scope-chips" role="group" aria-label={t("تصفية حسب العملية", "Filter by action")}>
        {["all", ...verbsPresent].map((verb) => (
          <button
            key={verb}
            type="button"
            className="ma-chip"
            aria-pressed={verbFilter === verb}
            onClick={() => setVerbFilter(verb)}
          >
            {verb === "all" ? t("الكل", "All") : verbLabel(verb)}
          </button>
        ))}
      </div>

      {visible.map((area) => {
        const areaScopes = area.scopes.map((option) => option.scope);
        const viewScopes = area.scopes.filter((option) => option.verb === "view").map((option) => option.scope);
        const allOn = areaScopes.every((scope) => value.includes(scope));
        return (
          <fieldset key={area.area}>
            <legend className="ma-label">{pick(area.label, area.area)}</legend>
            <div className="ma-scope-chips">
              {viewScopes.length ? (
                <button
                  type="button"
                  className="ma-chip"
                  onClick={() => setMany(viewScopes, true)}
                >
                  {t("عرض فقط", "View only")}
                </button>
              ) : null}
              <button
                type="button"
                className="ma-chip"
                onClick={() => setMany(areaScopes, !allOn)}
              >
                {allOn ? t("إلغاء الكل", "Clear all") : t("تحديد الكل", "Select all")}
              </button>
            </div>
            <div className="ma-cols ma-cols--2">
              {area.scopes.map((option) => {
                const verb = option.verb ?? "view";
                const checked = value.includes(option.scope);
                const implied = !checked && covered.has(option.scope);
                return (
                  <label key={option.scope} className="ma-check">
                    <input
                      type="checkbox"
                      checked={checked || implied}
                      disabled={implied}
                      onChange={() => toggle(option.scope)}
                    />
                    <span>
                      <span className={`ma-badge ${VERB_TONE[verb] ?? ""}`}>{verbLabel(verb)}</span>{" "}
                      {pick(option.label, option.scope)}
                      {implied ? (
                        <span className="ma-cell-sub">{t("مشمولة في «كل التعديلات»", "Included in “All edits”")}</span>
                      ) : null}
                      {option.resources?.length ? (
                        <span className="ma-cell-sub">
                          {t("على: ", "On: ")}
                          {option.resources.map(resourceLabel).join(lang === "ar" ? "، " : ", ")}
                        </span>
                      ) : null}
                      {option.pages?.length ? (
                        <span className="ma-cell-sub">
                          {t("الصفحات: ", "Pages: ")}
                          {option.pages.map(pageLabel).join(lang === "ar" ? "، " : ", ")}
                        </span>
                      ) : null}
                      <span className="ma-cell-sub" dir="ltr">{option.scope}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
      {value.length === 0 ? (
        <p className="ma-muted">{t("لم تُحدد صلاحيات بعد.", "No scopes selected yet.")}</p>
      ) : (
        <p className="ma-muted">
          {t(`المحدّد: ${value.length}`, `Selected: ${value.length}`)}
        </p>
      )}
    </div>
  );
}
