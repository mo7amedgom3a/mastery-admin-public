import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { accessQueries } from "@/lib/api";
import { useAdminAuth } from "@/lib/auth/store";
import { useLang, useT } from "@/lib/i18n";

/**
 * Who else may open the copy saved to the reports library (SEC-03): the permissions an admin needs to see it.
 * Only the admin's own permissions are offered (the API refuses any other with 422). None picked = every permission
 * the admin holds, so nobody with less access sees the file.
 */
export function LibraryScopePicker({ value, onChange }: { value: string[]; onChange: (scopes: string[]) => void }) {
  const t = useT();
  const lang = useLang();
  const held = useAdminAuth((state) => state.admin?.scopes ?? []);
  const isSuper = held.includes("*");
  const catalog = useQuery({ ...accessQueries.scopes(), staleTime: 10 * 60_000 });
  const [search, setSearch] = useState("");

  const options = useMemo(() => {
    const labels = new Map<string, string>();
    for (const area of catalog.data?.areas ?? []) {
      for (const option of area.scopes) labels.set(option.scope, option.label?.[lang] ?? option.label?.en ?? option.scope);
    }
    // A super admin holds every scope; everyone else only the ones on their account.
    const own = isSuper ? [...labels.keys()] : held.filter((scope) => scope !== "*");
    const needle = search.trim().toLowerCase();
    return own
      .map((scope) => ({ scope, label: labels.get(scope) ?? scope }))
      .filter((row) => !needle || row.scope.toLowerCase().includes(needle) || row.label.toLowerCase().includes(needle))
      .sort((a, b) => a.scope.localeCompare(b.scope));
  }, [catalog.data, held, isSuper, lang, search]);

  return (
    <details className="ma-xport__section">
      <summary className="ma-xport__heading" style={{ cursor: "pointer" }}>
        <span>
          {t("من يرى النسخة المحفوظة", "Who can open the saved copy")}
          {value.length ? ` (${value.length})` : ""}
        </span>
      </summary>
      <span className="ma-xport__hint">
        {t(
          "اختر الصلاحيات التي يحتاجها المشرف لفتح هذا التقرير من المكتبة (من صلاحياتك فقط). بلا اختيار: من يملك كل صلاحياتك فقط.",
          "Pick the permissions an admin needs to open this report in the library (only yours are offered). None picked: only admins holding all of your permissions.",
        )}
      </span>
      {value.length ? (
        <div className="ma-xport__row" style={{ flexWrap: "wrap", gap: 4 }}>
          {value.map((scope) => (
            <button key={scope} type="button" className="ma-badge ma-badge--info" onClick={() => onChange(value.filter((item) => item !== scope))} title={t("إزالة", "Remove")}>
              <bdi dir="ltr">{scope}</bdi> ×
            </button>
          ))}
        </div>
      ) : null}
      <input
        className="ma-input"
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("ابحث في صلاحياتك…", "Search your permissions…")}
        aria-label={t("ابحث في صلاحياتك", "Search your permissions")}
      />
      <div className="ma-xport__cols" style={{ maxHeight: 200, overflowY: "auto" }}>
        {options.map((row) => (
          <label className="ma-check" key={row.scope}>
            <input
              type="checkbox"
              checked={value.includes(row.scope)}
              onChange={(event) => onChange(event.target.checked ? [...value, row.scope] : value.filter((item) => item !== row.scope))}
            />
            <span title={row.scope}>{row.label}</span>
          </label>
        ))}
      </div>
    </details>
  );
}
