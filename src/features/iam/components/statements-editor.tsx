import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { securityQueries, type PolicyStatement, type PolicyVocabulary } from "@/lib/api";

import { cleanStatements, emptyStatement } from "./policy-utils";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";

/**
 * Editor for dynamic policy statements: allow/deny, scope patterns, records and conditions.
 * Form view for the common shapes, JSON view for everything (both edit the same list).
 */

type Row = { operator: string; key: string; value: string };

const LIST_OPERATORS = new Set(["TimeOfDayBetween", "TimeOfDayNotBetween", "NumericBetween"]);

function conditionRows(statement: PolicyStatement): Row[] {
  const rows: Row[] = [];
  for (const [operator, keys] of Object.entries(statement.conditions ?? {})) {
    for (const [key, value] of Object.entries(keys)) {
      rows.push({ operator, key, value: Array.isArray(value) ? value.join(", ") : String(value) });
    }
  }
  return rows;
}

function parseValue(operator: string, raw: string): unknown {
  const base = operator.replace(/IfExists$/, "");
  const parts = raw.split(",").map((part) => part.trim()).filter(Boolean);
  if (base === "Bool") return raw.trim().toLowerCase() === "true";
  if (base === "Null") return raw.trim().toLowerCase() !== "false";
  if (LIST_OPERATORS.has(base) || parts.length > 1) return parts;
  return parts[0] ?? "";
}

function rowsToConditions(rows: Row[]): PolicyStatement["conditions"] {
  const out: Record<string, Record<string, unknown>> = {};
  for (const row of rows) {
    if (!row.operator || !row.key) continue;
    out[row.operator] = { ...(out[row.operator] ?? {}), [row.key]: parseValue(row.operator, row.value) };
  }
  return out;
}

const splitList = (raw: string) =>
  raw
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);

export function StatementsEditor({
  value,
  onChange,
  readOnly,
  resourcePolicy = false,
}: {
  value: PolicyStatement[];
  onChange: (next: PolicyStatement[]) => void;
  readOnly?: boolean;
  resourcePolicy?: boolean;
}) {
  const t = useT();
  const vocabulary = useQuery(securityQueries.vocabulary());
  const [mode, setMode] = useState<"form" | "json">("form");
  const [json, setJson] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);

  const update = (index: number, patch: Partial<PolicyStatement>) =>
    onChange(value.map((statement, i) => (i === index ? { ...statement, ...patch } : statement)));

  return (
    <div className="ma-stack">
      <div className="ma-row" style={{ justifyContent: "space-between" }}>
        <span className="ma-muted">
          {t(
            "المنع يتغلب دائمًا. الشروط كلها يجب أن تتحقق ليطبَّق البند.",
            "Deny always wins. Every condition must hold for a statement to apply.",
          )}
        </span>
        <SelectField
          label={t("العرض", "View")}
          value={mode}
          onChange={(next) => {
            if (next === "json" && mode === "form") setJson(JSON.stringify(cleanStatements(value), null, 2));
            if (next === "form" && mode === "json") {
              try {
                onChange(JSON.parse(json) as PolicyStatement[]);
                setJsonError(null);
              } catch (error) {
                setJsonError(String(error));
                return;
              }
            }
            setMode(next as "form" | "json");
          }}
          options={[
            { value: "form", label: t("نموذج", "Form") },
            { value: "json", label: "JSON" },
          ]}
        />
      </div>

      {mode === "json" ? (
        <>
          <textarea
            className="ma-input ma-textarea"
            dir="ltr"
            rows={16}
            value={json}
            readOnly={readOnly}
            style={{ fontFamily: "var(--font-mono, monospace)", fontSize: 12 }}
            onChange={(event) => {
              setJson(event.target.value);
              try {
                onChange(JSON.parse(event.target.value) as PolicyStatement[]);
                setJsonError(null);
              } catch (error) {
                setJsonError(String(error));
              }
            }}
          />
          {jsonError ? <Alert kind="warning" title={t("JSON غير صالح", "Invalid JSON")}>{jsonError}</Alert> : null}
        </>
      ) : (
        <>
          {value.length === 0 ? (
            <p className="ma-muted">{t("لا بنود بعد.", "No statements yet.")}</p>
          ) : null}
          {value.map((statement, index) => (
            <StatementCard
              key={index}
              index={index}
              statement={statement}
              vocabulary={vocabulary.data}
              readOnly={readOnly}
              resourcePolicy={resourcePolicy}
              onChange={(patch) => update(index, patch)}
              onRemove={() => onChange(value.filter((_, i) => i !== index))}
            />
          ))}
          {!readOnly ? (
            <div>
              <Button
                sm
                icon="plus"
                label={t("إضافة بند", "Add statement")}
                onClick={() => onChange([...value, emptyStatement(resourcePolicy)])}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function StatementCard({
  index,
  statement,
  vocabulary,
  readOnly,
  resourcePolicy,
  onChange,
  onRemove,
}: {
  index: number;
  statement: PolicyStatement;
  vocabulary?: PolicyVocabulary;
  readOnly?: boolean;
  resourcePolicy: boolean;
  onChange: (patch: Partial<PolicyStatement>) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const rows = conditionRows(statement);
  const operators = vocabulary?.operators ?? [];
  const keys = [
    ...(vocabulary?.context_keys ?? []).map((item) => item.key),
    ...new Set((vocabulary?.resource_types ?? []).flatMap((type) => type.attributes.map((attr) => attr.key))),
  ];
  const setRows = (next: Row[]) => onChange({ conditions: rowsToConditions(next) });

  return (
    <div className="ma-card" style={{ padding: "var(--space-4)" }}>
      <div className="ma-row" style={{ justifyContent: "space-between", marginBottom: "var(--space-3)" }}>
        <span className="ma-row" style={{ gap: 8 }}>
          <strong>#{index + 1}</strong>
          <Badge
            def={{
              label: statement.effect === "deny" ? { ar: "منع", en: "Deny" } : { ar: "سماح", en: "Allow" },
              tone: statement.effect === "deny" ? "danger" : "success",
            }}
          />
          {statement.source_name ? <span className="ma-cell-sub">{statement.source_name}</span> : null}
        </span>
        {!readOnly ? <Button sm kind="ghost" icon="trash" label={t("حذف", "Remove")} onClick={onRemove} /> : null}
      </div>
      <div className="ma-form">
        <div className="ma-cols ma-cols--2">
          <label className="ma-field">
            <span className="ma-label">{t("التأثير", "Effect")}</span>
            <SelectField
              label={t("التأثير", "Effect")}
              size="md"
              value={statement.effect}
              onChange={(next) => !readOnly && onChange({ effect: next as PolicyStatement["effect"] })}
              options={[
                { value: "deny", label: t("منع", "Deny") },
                { value: "allow", label: t("سماح", "Allow") },
              ]}
            />
          </label>
          <label className="ma-field">
            <span className="ma-label">{t("الاسم (اختياري)", "Label (optional)")}</span>
            <input
              className="ma-input"
              dir="ltr"
              value={statement.sid ?? ""}
              readOnly={readOnly}
              onChange={(event) => onChange({ sid: event.target.value || null })}
              placeholder="WorkHoursOnly"
            />
          </label>
        </div>
        <label className="ma-field">
          <span className="ma-label">{t("الإجراءات (صلاحيات، يقبل *)", "Actions (scopes, * allowed)")}</span>
          <input
            className="ma-input"
            dir="ltr"
            value={statement.actions.join(", ")}
            readOnly={readOnly}
            onChange={(event) => onChange({ actions: splitList(event.target.value) })}
            placeholder="admin:payments:refund, admin:customers:*"
          />
        </label>
        <label className="ma-field">
          <span className="ma-label">{t("السجلات", "Records")}</span>
          <input
            className="ma-input"
            dir="ltr"
            value={(statement.resources ?? ["*"]).join(", ")}
            readOnly={readOnly}
            onChange={(event) => onChange({ resources: splitList(event.target.value) })}
            placeholder="* | mastery:customer/* | mastery:order/<id>"
          />
          <span className="ma-cell-sub" dir="ltr">
            {(vocabulary?.resource_types ?? []).map((type) => type.pattern).join(" · ")}
          </span>
        </label>
        {resourcePolicy ? (
          <label className="ma-field">
            <span className="ma-label">{t("لمن (مشرف أو فريق)", "Who (admin or team)")}</span>
            <input
              className="ma-input"
              dir="ltr"
              value={(statement.principals ?? []).join(", ")}
              readOnly={readOnly}
              onChange={(event) => onChange({ principals: splitList(event.target.value) })}
              placeholder="admin:<uuid>, group:support, *"
            />
          </label>
        ) : null}
        <div className="ma-field">
          <span className="ma-label">{t("الشروط", "Conditions")}</span>
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="ma-row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
              <SelectField
                label={t("المعامل", "Operator")}
                value={row.operator}
                onChange={(next) => setRows(rows.map((r, i) => (i === rowIndex ? { ...r, operator: next } : r)))}
                options={[...new Set([row.operator, ...operators])].map((op) => ({ value: op, label: op }))}
              />
              <SelectField
                label={t("المفتاح", "Key")}
                value={row.key}
                onChange={(next) => setRows(rows.map((r, i) => (i === rowIndex ? { ...r, key: next } : r)))}
                options={[...new Set([row.key, ...keys])].map((key) => ({ value: key, label: key }))}
              />
              <input
                className="ma-input"
                dir="ltr"
                style={{ flex: 1, minWidth: 160 }}
                value={row.value}
                readOnly={readOnly}
                placeholder={LIST_OPERATORS.has(row.operator) ? "08:00, 20:00" : "SA, AE"}
                onChange={(event) =>
                  setRows(rows.map((r, i) => (i === rowIndex ? { ...r, value: event.target.value } : r)))
                }
              />
              {!readOnly ? (
                <Button sm kind="ghost" icon="x" label="" aria-label={t("حذف", "Remove")} onClick={() => setRows(rows.filter((_, i) => i !== rowIndex))} />
              ) : null}
            </div>
          ))}
          {!readOnly ? (
            <div>
              <Button
                sm
                kind="ghost"
                icon="plus"
                label={t("إضافة شرط", "Add condition")}
                onClick={() =>
                  setRows([...rows, { operator: "TimeOfDayNotBetween", key: "request.time", value: "08:00, 20:00" }])
                }
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
