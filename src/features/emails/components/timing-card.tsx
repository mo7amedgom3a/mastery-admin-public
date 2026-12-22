import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { emailKeys, saveEmailTypeSettings, type EmailTypeDetail } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Card, ErrorAlert, Field } from "@/components/ui/kit";
import { toast } from "@/components/ui/toast";
import { studioError } from "@/features/emails/lib";

/** A type's timing values (send hour, days before a deadline...): whole numbers in a range. */
export function TimingCard({ type, canEdit }: { type: EmailTypeDetail; canEdit: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  // The page remounts this card (its key) when the saved values change.
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(type.timing.map((item) => [item.name, String(item.value)])),
  );

  const save = useMutation({
    mutationFn: () =>
      saveEmailTypeSettings(type.key, {
        enabled: type.enabled,
        rotation: type.rotation,
        timing: Object.fromEntries(type.timing.map((item) => [item.name, Number(values[item.name])])),
      }),
    onSuccess: () => {
      toast.success(t("حُفظ التوقيت", "Timing saved"));
      void queryClient.invalidateQueries({ queryKey: emailKeys.all });
    },
  });

  if (!type.timing.length) return null;
  const invalid = type.timing.some((item) => {
    const n = Number(values[item.name]);
    return !Number.isInteger(n) || n < item.minimum || n > item.maximum;
  });
  const changed = type.timing.some((item) => String(item.value) !== values[item.name]);

  return (
    <Card title={t("التوقيت", "Timing")}>
      <div className="ma-em-stack">
        {type.timing.map((item) => (
          <Field
            key={item.name}
            id={`timing-${item.name}`}
            type="number"
            label={item.label}
            value={values[item.name] ?? ""}
            onChange={(next) => setValues((current) => ({ ...current, [item.name]: next }))}
            min={item.minimum}
            max={item.maximum}
            step={1}
            disabled={!canEdit}
            hint={`${item.hint ? `${item.hint} ` : ""}${t(`بين ${item.minimum} و${item.maximum}، الافتراضي ${item.default}.`, `${item.minimum}–${item.maximum}, default ${item.default}.`)}`}
          />
        ))}
        {canEdit ? (
          <Button
            kind="primary"
            sm
            label={t("حفظ التوقيت", "Save timing")}
            disabled={!changed || invalid || save.isPending}
            onClick={() => save.mutate()}
          />
        ) : null}
        <ErrorAlert error={studioError(save.error)?.message} />
      </div>
    </Card>
  );
}
