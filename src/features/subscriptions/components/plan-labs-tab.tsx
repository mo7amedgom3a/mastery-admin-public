import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  setSubscriptionPlanLabs,
  subscriptionKeys,
  subscriptionQueries,
  type SubscriptionPlan,
  type SubscriptionPlanLab,
  type SubscriptionPlanLabsMode,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { productStatusBadge } from "@/lib/status";
import { toast } from "@/components/ui/toast";
import { Alert, Badge, Button, Card, Empty, ErrorAlert, FormActions, IconButton, Loading } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";
import { CheckPicker, SegmentedChoice } from "@/features/learning/product-form";

type Mode = "included" | "selectable";
type Item = { lab_id: string; access_mode: Mode; title: string; slug: string | null; status: string | null };

const FREE_BADGE = { label: { ar: "مجاني", en: "Free" }, tone: "success" } as const;

function savedItems(plan: SubscriptionPlan): Item[] {
  const labs = plan.labs;
  if (!labs) return [];
  const toItem = (lab: SubscriptionPlanLab, access_mode: Mode): Item => ({
    lab_id: lab.lab_id,
    access_mode,
    title: lab.title ?? lab.slug ?? lab.lab_id,
    slug: lab.slug ?? null,
    status: lab.status ?? null,
  });
  const byOrder = <T extends { sort_order?: number }>(rows: T[]) => [...rows].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  return [
    ...byOrder(labs.included ?? []).map((lab) => toItem(lab, "included")),
    ...byOrder(labs.selectable ?? []).map((lab) => toItem(lab, "selectable")),
  ];
}

/**
 * The practice labs a plan unlocks (`PUT /admin/subscriptions/plans/{id}/labs`): none, every lab, or a custom set of
 * labs every subscriber gets plus an optional pool each subscription picks `allowance` labs from. Free labs are open
 * to everyone anyway. Existing subscribers keep the labs their plan snapshot granted.
 */
export function PlanLabsTab({ plan }: { plan: SubscriptionPlan }) {
  const t = useT();
  const queryClient = useQueryClient();
  const writable = can("subscriptionsWrite.write");
  const company = plan.audience_type === "company";
  const options = useQuery(subscriptionQueries.labOptions());

  const [mode, setMode] = useState<SubscriptionPlanLabsMode>(plan.labs?.mode ?? "none");
  const [items, setItems] = useState<Item[]>(() => savedItems(plan));
  const [allowance, setAllowance] = useState<number>(plan.labs?.allowance ?? 0);
  const [addMode, setAddMode] = useState<Mode>("included");

  const freeIds = useMemo(() => new Set((options.data ?? []).filter((o) => o.access_tier === "free").map((o) => o.lab_id)), [options.data]);
  const included = items.filter((i) => i.access_mode === "included");
  const pool = items.filter((i) => i.access_mode === "selectable");
  const custom = mode === "custom";
  // The allowance only applies to a pool, and can't exceed it.
  const effectiveAllowance = custom && pool.length ? Math.min(Math.max(allowance, 1), pool.length) : 0;

  const pickerOptions = (options.data ?? []).map((o) => ({
    value: o.lab_id,
    label: o.title || o.slug,
    hint: [o.access_tier === "free" ? t("مجاني", "Free") : null, o.category_name, o.minutes ? t(`${o.minutes} دقيقة`, `${o.minutes} min`) : null]
      .filter(Boolean)
      .join(" · "),
  }));
  const pickedInMode = items.filter((i) => i.access_mode === addMode).map((i) => i.lab_id);

  const toggle = (value: string | number) => {
    const id = String(value);
    setItems((prev) => {
      const existing = prev.find((i) => i.lab_id === id);
      if (existing) {
        // Clicking a lab listed under the other list moves it to the current one.
        return existing.access_mode === addMode
          ? prev.filter((i) => i.lab_id !== id)
          : [...prev.filter((i) => i.lab_id !== id), { ...existing, access_mode: addMode }];
      }
      const option = options.data?.find((o) => o.lab_id === id);
      return [...prev, { lab_id: id, access_mode: addMode, title: option?.title ?? option?.slug ?? id, slug: option?.slug ?? null, status: option?.status ?? "published" }];
    });
  };
  const move = (id: string, delta: -1 | 1) =>
    setItems((prev) => {
      const index = prev.findIndex((i) => i.lab_id === id);
      const listMode = prev[index]?.access_mode;
      let target = index + delta;
      while (target >= 0 && target < prev.length && prev[target].access_mode !== listMode) target += delta;
      if (index < 0 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const body = () => {
    if (!custom) return { mode, allowance: 0, labs: [] };
    const order = (list: Item[]) => list.map((i, index) => ({ lab_id: i.lab_id, access_mode: i.access_mode, sort_order: index }));
    return { mode, allowance: effectiveAllowance, labs: [...order(included), ...order(pool)] };
  };

  const save = useMutation({
    mutationFn: () => setSubscriptionPlanLabs(plan.plan_id, body()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: subscriptionKeys.all });
      toast.success(t("تم حفظ معامل الباقة", "Plan labs saved"));
    },
  });

  const saved = plan.labs;
  const savedBody = {
    mode: saved?.mode ?? "none",
    allowance: saved?.mode === "custom" ? (saved.allowance ?? 0) : 0,
    labs: saved?.mode === "custom" ? savedItems(plan).map((i) => [i.lab_id, i.access_mode]) : [],
  };
  const current = body();
  const dirty =
    JSON.stringify({ mode: current.mode, allowance: current.allowance, labs: current.labs.map((l) => [l.lab_id, l.access_mode]) }) !==
    JSON.stringify(savedBody);
  const invalid = custom && items.length === 0;

  const list = (listMode: Mode) => {
    const rows = listMode === "included" ? included : pool;
    if (rows.length === 0) {
      return <Empty text={listMode === "included" ? t("لا توجد معامل مضمّنة.", "No included labs.") : t("لا توجد معامل للاختيار.", "No labs to pick from.")} />;
    }
    return (
      <ol className="ma-orderlist">
        {rows.map((item) => (
          <li className="ma-orderlist__row" key={item.lab_id}>
            <span className="ma-orderlist__main">
              <span className="ma-cell-main">{item.title}</span>
              {item.slug ? <span className="ma-cell-sub"><bdi>{item.slug}</bdi></span> : null}
            </span>
            {freeIds.has(item.lab_id) ? <Badge def={FREE_BADGE} /> : null}
            {item.status && item.status !== "published" ? <Badge def={productStatusBadge(item.status)} /> : null}
            {writable ? (
              <>
                <IconButton icon="chevron" label={t("لأعلى", "Move up")} onClick={() => move(item.lab_id, -1)} style={{ transform: "rotate(180deg)" }} />
                <IconButton icon="chevron" label={t("لأسفل", "Move down")} onClick={() => move(item.lab_id, 1)} />
                <IconButton icon="trash" label={t("إزالة", "Remove")} onClick={() => setItems((prev) => prev.filter((i) => i.lab_id !== item.lab_id))} />
              </>
            ) : null}
          </li>
        ))}
      </ol>
    );
  };

  const modes: { value: SubscriptionPlanLabsMode; label: string; hint: string }[] = [
    { value: "none", label: t("بدون معامل", "No labs"), hint: t("الباقة لا تفتح أي معمل مقفل.", "The plan unlocks no locked labs.") },
    { value: "all", label: t("كل المعامل", "All labs"), hint: t("كل المعامل المنشورة، وما يُنشر لاحقًا.", "Every published lab, and any published later.") },
    {
      value: "custom",
      label: t("معامل محددة", "Specific labs"),
      hint: t("معامل مضمّنة للجميع، ومجموعة اختيارية يختار منها المشترك عددًا محددًا.", "Labs everyone gets, plus an optional pool subscribers pick a set number from."),
    },
  ];

  return (
    <div className={custom && writable ? "ma-cols ma-cols--main-side" : undefined}>
      <div style={{ display: "grid", gap: "var(--space-4)" }}>
        <Card title={t("المعامل في الباقة", "Labs in this plan")}>
          <div className="ma-form">
            <div role="radiogroup" aria-label={t("المعامل في الباقة", "Labs in this plan")} style={{ display: "grid", gap: "var(--space-2)" }}>
              {modes.map((option) => (
                <label key={option.value} className="ma-check" style={{ justifyContent: "flex-start", alignItems: "flex-start", gap: 8, width: "100%" }}>
                  <input type="radio" name="plan-labs-mode" checked={mode === option.value} disabled={!writable} onChange={() => setMode(option.value)} />
                  <span>
                    <span className="ma-cell-main">{option.label}</span>
                    <span className="ma-cell-sub" style={{ display: "block" }}>{option.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <p className="ma-help" style={{ margin: 0 }}>
              {t(
                "المعامل المجانية مفتوحة للجميع أصلًا، فإضافتها هنا لا تغيّر شيئًا. المشتركون الحاليون يحتفظون بالمعامل التي اشتروها؛ التغيير يسري على الاشتراكات الجديدة.",
                "Free labs are open to everyone anyway, so adding them here changes nothing. Existing subscribers keep the labs they bought; changes apply to new subscriptions.",
              )}
            </p>
          </div>
        </Card>

        {custom ? (
          <>
            <Card title={t(`مضمّنة لكل المشتركين (${included.length})`, `Included for every subscriber (${included.length})`)}>
              {list("included")}
            </Card>
            <Card title={t(`مجموعة للاختيار (${pool.length})`, `Pick-from pool (${pool.length})`)}>
              {list("selectable")}
              {pool.length ? (
                <div className="ma-field" style={{ marginBlockStart: "var(--space-3)" }}>
                  <span className="ma-label">{t("عدد المعامل التي يختارها المشترك", "Labs each subscription picks")}</span>
                  <div className="ma-cell-flex" style={{ gap: "var(--space-2)" }}>
                    <Button sm kind="soft" label="−" aria-label={t("إنقاص", "Decrease")} disabled={!writable || effectiveAllowance <= 1}
                      onClick={() => setAllowance(effectiveAllowance - 1)} />
                    <strong style={{ minWidth: "2ch", textAlign: "center" }} aria-live="polite">{effectiveAllowance}</strong>
                    <Button sm kind="soft" label="+" aria-label={t("زيادة", "Increase")} disabled={!writable || effectiveAllowance >= pool.length}
                      onClick={() => setAllowance(effectiveAllowance + 1)} />
                    <span className="ma-help">{t(`من ${pool.length}`, `of ${pool.length}`)}</span>
                  </div>
                  <span className="ma-help">
                    {company
                      ? t("في باقات الشركات يختار المشتري المعامل للفريق كله.", "On company plans the buyer picks the labs for the whole team.")
                      : t("يختار كل مشترك معامله بعد الاشتراك.", "Each subscriber picks their labs after subscribing.")}
                  </span>
                </div>
              ) : null}
            </Card>
          </>
        ) : null}

        {invalid ? <Alert kind="warning" title={t("أضف معملًا واحدًا على الأقل، أو اختر «بدون معامل».", "Add at least one lab, or choose “No labs”.")} /> : null}
        <ErrorAlert error={save.error} title={t("تعذّر حفظ المعامل", "Couldn't save labs")} />
        {writable ? (
          <FormActions>
            <Button kind="primary" disabled={!dirty || invalid || save.isPending}
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ المعامل", "Save labs")} onClick={() => save.mutate()} />
          </FormActions>
        ) : null}
      </div>

      {custom && writable ? (
        <Card title={t("إضافة معامل", "Add labs")}>
          <div className="ma-form">
            <SegmentedChoice<Mode> label={t("أضف إلى", "Add to")} value={addMode} onChange={setAddMode}
              options={[
                { value: "included", label: t("مضمّنة للجميع", "Included") },
                { value: "selectable", label: t("مجموعة الاختيار", "Pick-from pool") },
              ]} />
            <PageState error={options.error}>
              {options.isLoading ? <Loading /> : (
                <CheckPicker id="plan-labs" label={t("المعامل المنشورة", "Published labs")} options={pickerOptions}
                  selected={pickedInMode} onToggle={toggle}
                  hint={t("الضغط على معمل في القائمة الأخرى ينقله إلى هنا.", "Picking a lab from the other list moves it here.")}
                  emptyText={t("لا توجد معامل منشورة.", "No published labs.")}
                  searchPlaceholder={t("ابحث عن معمل…", "Search labs…")} />
              )}
            </PageState>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
