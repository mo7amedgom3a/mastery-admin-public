import type { WaField, WaRemoteTemplate, WaValues } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Field } from "@/components/ui/kit";

const FIXED = "__text__";

/** What fills each variable of a template: a value of the message, or fixed words. */
export function ValueFields({
  template,
  fields,
  values,
  onChange,
  disabled,
}: {
  template: WaRemoteTemplate;
  fields: WaField[];
  values: WaValues;
  onChange: (values: WaValues) => void;
  disabled?: boolean;
}) {
  const t = useT();
  if (!template.variables.length) return <p className="ma-em-stat">{t("لا متغيرات في هذا القالب.", "This template has no variables.")}</p>;
  return (
    <div className="ma-em-stack">
      {template.variables.map((key, index) => {
        const value = values[key] ?? {};
        const fixed = value.field === undefined && value.text !== undefined;
        return (
          <div key={key} className="ma-wa-value">
            <Field
              id={`wa-value-${key}`}
              label={t(`المتغير {{${key}}}`, `Variable {{${key}}}`)}
              hint={template.samples[index] ? t(`مثاله عند ميتا: ${template.samples[index]}`, `Its sample at Meta: ${template.samples[index]}`) : undefined}
              value={fixed ? FIXED : value.field ?? ""}
              disabled={disabled}
              onChange={(next) => onChange({ ...values, [key]: next === FIXED ? { text: "" } : next ? { field: next } : {} })}
              options={[
                ["", t("اختر قيمة", "Choose a value")],
                ...fields.map((field): [string, string] => [field.name, `${field.label} (${field.sample})`]),
                [FIXED, t("نص ثابت", "Fixed words")],
              ]}
            />
            {fixed ? (
              <Field id={`wa-text-${key}`} label={t("النص", "Words")} value={value.text ?? ""} disabled={disabled} maxLength={300}
                onChange={(text) => onChange({ ...values, [key]: { text } })} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
