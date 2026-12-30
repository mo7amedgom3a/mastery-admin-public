import { useState } from "react";

import type { FlowColor } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Badge, Button, ErrorAlert, Field } from "@/components/ui/kit";
import { waError } from "@/features/whatsapp/lib";
import { COLOR_LABEL, named } from "./labels";

export type LabelValue = { name: string; color: FlowColor; description: string | null };

/** Name and colour of a tag or a stage; a tag has a description too. */
export function LabelForm({ id, start, describe = false, busy, error, submit, onSubmit, onCancel }: {
  id: string;
  start?: Partial<LabelValue>;
  describe?: boolean;
  busy: boolean;
  error: unknown;
  submit: string;
  onSubmit: (value: LabelValue) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(start?.name ?? "");
  const [color, setColor] = useState<FlowColor>(start?.color ?? "neutral");
  const [description, setDescription] = useState(start?.description ?? "");
  return (
    <form className="ma-em-offer" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onSubmit({ name: name.trim(), color, description: description.trim() || null }); }}>
      <div className="ma-em-filters ma-em-filters--flush">
        <Field id={`${id}-name`} label={t("الاسم", "Name")} value={name} onChange={setName} maxLength={120} required />
        <Field id={`${id}-color`} label={t("اللون", "Colour")} value={color} onChange={(next) => setColor(next as FlowColor)}
          options={(Object.keys(COLOR_LABEL) as FlowColor[]).map((key): [string, string] => [key, t(COLOR_LABEL[key].ar, COLOR_LABEL[key].en)])} />
      </div>
      {describe ? <Field id={`${id}-description`} label={t("متى يُستخدم (اختياري)", "When to use it (optional)")} value={description} onChange={setDescription} maxLength={400} /> : null}
      <ErrorAlert error={error ? waError(error) : null} />
      <div className="ma-em-row">
        <Button type="submit" sm kind="primary" label={submit} disabled={busy || !name.trim()} />
        <Button sm kind="ghost" label={t("إلغاء", "Cancel")} onClick={onCancel} />
        {name.trim() ? <Badge def={named({ name: name.trim(), color })} /> : null}
      </div>
    </form>
  );
}
