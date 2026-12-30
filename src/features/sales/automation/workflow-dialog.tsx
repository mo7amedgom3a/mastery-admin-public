import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { createWorkflow, flowKeys, saveWorkflow, type FlowStage, type FlowStep, type FlowTag, type Workflow, type WorkflowInput } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Alert, Button, ErrorAlert, Field, IconButton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { toast } from "@/components/ui/toast";
import { waError } from "@/features/whatsapp/lib";
import { stepWords, waitWords } from "./labels";
import { StepEditor } from "./step-editor";

const MAX_STEPS = 12;

export type Draft = Partial<WorkflowInput>;

/** An automation: who enters it, its steps in order, and when a customer leaves it. */
export function WorkflowDialog({ item, start, tags, stages, placeholders, onClose }: {
  item: Workflow | null;
  start: Draft;
  tags: FlowTag[];
  stages: FlowStage[];
  placeholders: Record<string, string>;
  onClose: () => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("emailCampaigns.write");
  const from = item ?? start;
  const [name, setName] = useState(from.name ?? "");
  const [trigger, setTrigger] = useState(from.trigger_id ? `${from.trigger_kind ?? "tag"}:${from.trigger_id}` : "none");
  const [steps, setSteps] = useState<{ key: number; step: FlowStep }[]>(() => (from.steps ?? []).map((step, key) => ({ key, step })));
  const [nextKey, setNextKey] = useState(steps.length);
  // One step is open at a time.
  const [open, setOpen] = useState<number | null>(steps.length === 1 ? 0 : null);
  const [stop, setStop] = useState(from.stop_on_purchase ?? true);
  const [repeat, setRepeat] = useState(String(from.repeat_days ?? 30));
  const on = item?.status === "active";
  const locked = !canWrite || on;
  const [kind, id] = trigger.split(":") as ["tag" | "stage" | "none", string];
  const nameOf = (row: string | undefined) => tags.find((tag) => tag.tag_id === row)?.name ?? stages.find((stage) => stage.stage_id === row)?.name ?? "";
  const save = useMutation({
    mutationFn: () => {
      const body: WorkflowInput = { name: name.trim(), trigger_kind: kind === "stage" ? "stage" : "tag", trigger_id: id, steps: steps.map((row) => row.step), stop_on_purchase: stop, repeat_days: Number(repeat) };
      return item ? saveWorkflow(item.workflow_id, { ...body, revision: item.revision }) : createWorkflow(body);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: flowKeys.all });
      toast.success(item ? t("حُفظت", "Saved") : t("أُضيفت، وهي متوقفة حتى تشغّلها", "Added. It stays off until you turn it on"));
      onClose();
    },
  });
  const add = () => {
    setSteps([...steps, { key: nextKey, step: { wait_hours: steps.length ? 48 : 0, action: "email" } }]);
    setOpen(nextKey);
    setNextKey(nextKey + 1);
  };
  const move = (index: number, by: number) => {
    const next = [...steps];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setSteps(next);
  };
  const ready = name.trim() && kind !== "none" && Number(repeat) >= 1 && Number(repeat) <= 365;
  return (
    <Modal
      open
      size="xl"
      onOpenChange={(next) => (next ? null : onClose())}
      title={item ? item.name : t("أتمتة جديدة", "New automation")}
      footer={
        <>
          {locked ? null : <Button kind="primary" label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : item ? t("حفظ", "Save") : t("إضافة", "Add")} disabled={!ready || save.isPending} onClick={() => save.mutate()} />}
          <Button kind="ghost" label={locked ? t("إغلاق", "Close") : t("إلغاء", "Cancel")} onClick={onClose} />
        </>
      }
    >
      <div className="ma-em-stack">
        {on && canWrite ? <Alert kind="info" title={t("هذه الأتمتة تعمل الآن. أوقفها أولًا لتعدّلها.", "This automation is on. Turn it off first to edit it.")} /> : null}
        <fieldset className="ma-em-plain" disabled={locked}>
          <div className="ma-em-filters ma-em-filters--flush">
            <Field id="flow-name" label={t("الاسم (يراه الفريق فقط)", "Name (only the team sees it)")} value={name} onChange={setName} required maxLength={200} />
            <Field id="flow-trigger" label={t("تبدأ عندما يأخذ العميل", "Starts when the customer gets")} value={trigger} onChange={setTrigger}
              options={[
                ["none", t("اختر وسمًا أو مرحلة", "Choose a tag or a stage")],
                ...tags.map((tag): [string, string] => [`tag:${tag.tag_id}`, t(`وسم: ${tag.name}`, `Tag: ${tag.name}`)]),
                ...stages.map((stage): [string, string] => [`stage:${stage.stage_id}`, t(`مرحلة: ${stage.name}`, `Stage: ${stage.name}`)]),
              ]} />
          </div>
        </fieldset>

        <section className="ma-em-stack" aria-label={t("الخطوات", "Steps")}>
          <span className="ma-label">{t("الخطوات بالترتيب", "Steps, in order")}</span>
          <ol className="ma-flow-steps">
            {steps.map(({ key, step }, index) => (
              <li key={key} className="ma-em-offer">
                <div className="ma-flow-row">
                  <button type="button" className="ma-flow-step" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                    <small>{index + 1}. {waitWords(step.wait_hours, index === 0, t)}</small>
                    <strong>{stepWords(step, nameOf, t)}</strong>
                  </button>
                  {locked ? null : (
                    <span className="ma-em-row">
                      <IconButton icon="up" label={t(`تقديم الخطوة ${index + 1}`, `Move step ${index + 1} earlier`)} disabled={!index} onClick={() => move(index, -1)} />
                      <IconButton icon="down" label={t(`تأخير الخطوة ${index + 1}`, `Move step ${index + 1} later`)} disabled={index === steps.length - 1} onClick={() => move(index, 1)} />
                      <IconButton icon="trash" label={t(`حذف الخطوة ${index + 1}`, `Delete step ${index + 1}`)} onClick={() => setSteps(steps.filter((row) => row.key !== key))} />
                    </span>
                  )}
                </div>
                {open === key ? (
                  <StepEditor step={step} first={index === 0} tags={tags} stages={stages} placeholders={placeholders} disabled={locked || save.isPending}
                    onChange={(next) => setSteps((current) => current.map((row) => (row.key === key ? { key, step: next } : row)))} />
                ) : null}
              </li>
            ))}
          </ol>
          {locked || steps.length >= MAX_STEPS ? null : <div><Button sm icon="plus" label={t("خطوة جديدة", "Add a step")} onClick={add} /></div>}
        </section>

        <fieldset className="ma-em-stack ma-em-plain" disabled={locked}>
          <label className="ma-check">
            <input type="checkbox" checked={stop} onChange={(event) => setStop(event.target.checked)} />
            <span>{t("توقّف فورًا إذا اشترى العميل", "Stop as soon as the customer buys")}</span>
          </label>
          <div className="ma-em-filters ma-em-filters--flush">
            <Field id="flow-repeat" type="number" min={1} max={365} label={t("لا تُعاد للعميل نفسه قبل (أيام)", "Not again for the same customer for (days)")} value={repeat} onChange={setRepeat} />
          </div>
          <p className="ma-help">
            {t("يخرج العميل أيضًا إذا زال الوسم أو تغيّرت المرحلة. لا تُرسل رسائل بين 10 مساءً و9 صباحًا بتوقيت الرياض.", "The customer also leaves when the tag comes off or the stage changes. Nothing is sent between 10 pm and 9 am Riyadh time.")}
          </p>
        </fieldset>
        <ErrorAlert error={save.error ? waError(save.error) : null} />
      </div>
    </Modal>
  );
}
