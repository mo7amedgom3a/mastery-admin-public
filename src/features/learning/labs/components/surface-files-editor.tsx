import { lazy, Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { labSurfaceQueries } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Loading } from "@/components/ui/kit";

// CodeMirror is heavy: it loads when a surface block is opened, not with every lab form.
const HtmlEditor = lazy(() => import("@/features/emails/components/html-editor").then((module) => ({ default: module.HtmlEditor })));

/** The same rule as the server and the sandbox: a plain lower-case name with one of four endings. */
const FILE_NAME = /^[a-z0-9][a-z0-9_-]{0,40}\.(?:html|css|js|json)$/;
const ENTRY = "index.html";
const MAX_FILES = 24;
/** The server's cap for all files of one surface together. */
const MAX_CHARS = 500_000;

function ordered(names: string[]): string[] {
  return [...names].sort((a, b) => (a === ENTRY ? -1 : b === ENTRY ? 1 : a.localeCompare(b)));
}

/**
 * The files of a `surface` block (custom lab UI): index.html plus the css, js and json it links by
 * name. The code runs on the sandbox host with the `lab` SDK and the approved libraries only; the
 * reference below is the one the AI tools get.
 */
export function SurfaceFilesEditor({ value, onChange }: { value: Record<string, unknown>; onChange: (value: Record<string, string>) => void }) {
  const t = useT();
  const files = Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const names = ordered(Object.keys(files));
  const [picked, setPicked] = useState(ENTRY);
  const active = names.includes(picked) ? picked : names[0] ?? "";
  const [adding, setAdding] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const kit = useQuery({ ...labSurfaceQueries.kit(), enabled: help });

  const total = names.reduce((sum, name) => sum + files[name].length, 0);
  const newName = (adding ?? "").trim();
  const nameProblem = !newName
    ? null
    : !FILE_NAME.test(newName)
      ? t("اسم بأحرف إنجليزية صغيرة وأرقام ينتهي بـ ‎.html أو ‎.css أو ‎.js أو ‎.json", "Lower-case letters and digits, ending in .html, .css, .js or .json")
      : newName in files
        ? t("هذا الملف موجود", "This file already exists")
        : null;

  const add = () => {
    if (!newName || nameProblem) return;
    onChange({ ...files, [newName]: newName.endsWith(".json") ? "{}\n" : "" });
    setPicked(newName);
    setAdding(null);
  };
  const remove = (name: string) => {
    const next = { ...files };
    delete next[name];
    onChange(next);
    setPicked(ENTRY);
  };

  return (
    <div style={{ display: "grid", gap: "var(--space-2)" }}>
      <div className="ma-cell-flex" role="tablist" aria-label={t("ملفات الواجهة", "Surface files")} style={{ gap: 6, flexWrap: "wrap" }}>
        {names.map((name) => (
          <Button key={name} sm kind={name === active ? "soft" : "ghost"} label={name} onClick={() => setPicked(name)} />
        ))}
        {adding === null ? (
          names.length < MAX_FILES ? <Button sm kind="ghost" icon="plus" label={t("ملف", "File")} onClick={() => setAdding("")} /> : null
        ) : (
          <span className="ma-cell-flex" style={{ gap: 6 }}>
            <input
              className="ma-input"
              dir="ltr"
              autoFocus
              style={{ inlineSize: 180 }}
              placeholder="chart.js"
              aria-label={t("اسم الملف الجديد", "New file name")}
              aria-invalid={!!nameProblem}
              value={adding}
              onChange={(event) => setAdding(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                } else if (event.key === "Escape") {
                  setAdding(null);
                }
              }}
            />
            <Button sm kind="soft" label={t("إضافة", "Add")} disabled={!newName || !!nameProblem} onClick={add} />
            <Button sm kind="ghost" label={t("إلغاء", "Cancel")} onClick={() => setAdding(null)} />
          </span>
        )}
      </div>
      {nameProblem ? <span className="ma-help" role="alert">{nameProblem}</span> : null}

      {active ? (
        <Suspense fallback={<Loading />}>
          <HtmlEditor
            key={active}
            value={files[active]}
            onChange={(text) => onChange({ ...files, [active]: text })}
            height="420px"
            label={`${active} — ${t("الكود", "code")}`}
          />
        </Suspense>
      ) : (
        <p className="ma-help">{t("أضف index.html: هو الملف الذي تبدأ منه الواجهة.", "Add index.html: the file the UI starts from.")}</p>
      )}

      <div className="ma-cell-flex" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <span className="ma-help ma-num" dir="ltr">
          {total.toLocaleString("en")} / {MAX_CHARS.toLocaleString("en")}
        </span>
        <span className="ma-cell-flex" style={{ gap: 6 }}>
          {active && active !== ENTRY ? (
            <Button sm kind="ghost" icon="trash" label={t(`حذف ${active}`, `Delete ${active}`)} onClick={() => remove(active)} />
          ) : null}
          <Button sm kind="ghost" label={help ? t("إخفاء مرجع SDK", "Hide the SDK reference") : t("مرجع SDK والمكتبات", "SDK reference & libraries")} onClick={() => setHelp((open) => !open)} />
        </span>
      </div>
      {!(ENTRY in files) && names.length ? (
        <span className="ma-help" role="alert">{t("لا يوجد index.html: الواجهة لن تعمل بدونه.", "There is no index.html: the UI cannot run without it.")}</span>
      ) : null}

      {help ? (
        kit.data ? (
          <div style={{ display: "grid", gap: "var(--space-2)" }}>
            <p className="ma-help" style={{ margin: 0 }}>
              {t(
                `المكتبات المعتمدة (حتى ${kit.data.max_libs} لكل واجهة). اكتب معرّفها في حقل «المكتبات»؛ لا يُحمَّل أي شيء آخر من الشبكة.`,
                `Approved libraries (up to ${kit.data.max_libs} per surface). Put the id in the “libraries” field; nothing else loads from the network.`,
              )}
            </p>
            <ul className="ma-help" style={{ margin: 0, paddingInlineStart: 18 }}>
              {kit.data.libs.map((lib) => (
                <li key={lib.id}>
                  <bdi dir="ltr"><strong>{lib.id}</strong> — {lib.title} {lib.version} ({lib.globals.join(", ")})</bdi>
                </li>
              ))}
            </ul>
            <pre className="ma-input" dir="ltr" style={{ whiteSpace: "pre-wrap", maxBlockSize: 360, overflow: "auto", fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>
              {kit.data.reference}
            </pre>
          </div>
        ) : kit.isError ? (
          <span className="ma-help" role="alert">{t("تعذّر تحميل المرجع.", "The reference could not be loaded.")}</span>
        ) : (
          <Loading />
        )
      ) : null}
    </div>
  );
}
