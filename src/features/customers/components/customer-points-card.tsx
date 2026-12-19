import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { adjustAiPoints, aiPointsKeys, aiPointsQueries, freezeAiPack, type AiBoughtPack, type AiStudentPoints } from "@/lib/api";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { Button, Card, Dl, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { AppLink } from "@/components/ui/app-link";
import { PageState } from "@/components/ui/primitives";
import { orderHref } from "@/lib/refs";
import { toast } from "@/components/ui/toast";

const MAX = 10_000;
const SHOWN = 10;

const WORK: Record<string, { ar: string; en: string }> = {
  message: { ar: "رسالة", en: "Message" },
  grading: { ar: "تصحيح إجابة مكتوبة", en: "Grading a written answer" },
  path: { ar: "رسالة لمخطِّط المسار", en: "Path planner message" },
  mind_map: { ar: "خريطة ذهنية", en: "Mind map" },
  flowchart: { ar: "مخطط خطوات", en: "Flowchart" },
  quiz: { ar: "اختبار قصير", en: "Quiz" },
  exam: { ar: "امتحان تجريبي", en: "Mock exam" },
  flashcards: { ar: "بطاقات مراجعة", en: "Flashcards" },
  study_guide: { ar: "دليل دراسي", en: "Study guide" },
  briefing: { ar: "ملخص سريع", en: "Briefing" },
  timeline: { ar: "خط زمني", en: "Timeline" },
};
const SOURCE: Record<string, { ar: string; en: string }> = {
  free: { ar: "نقاط مجانية", en: "Free points" },
  plan: { ar: "نقاط الباقة", en: "Plan points" },
  pack: { ar: "نقاط مشتراة", en: "Bought points" },
  gift: { ar: "نقاط من الفريق", en: "Points from staff" },
};
const KIND: Record<string, { ar: string; en: string }> = {
  expiry: { ar: "انتهت مدتها", en: "expired" },
  refund: { ar: "استُردت", en: "refunded" },
  adjustment: { ar: "خصم من الفريق", en: "taken by staff" },
};

/** A student's points for «ماستري الذكي», what they went to, and a correction with a reason. */
export function CustomerPointsCard({ customerId }: { customerId: string }) {
  const t = useT();
  const lang = useLang();
  const writable = useCan("customers.points");
  const query = useQuery(aiPointsQueries.student(customerId));
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const [freezing, setFreezing] = useState<AiBoughtPack | null>(null);
  const points = query.data;
  const label = (kind: string, what: string) => {
    const name = (kind === "charge" ? WORK : SOURCE)[what]?.[lang] ?? what;
    return KIND[kind] ? `${name} (${KIND[kind][lang]})` : name;
  };

  return (
    <Card
      title={t("نقاط ماستري الذكي", "Study agent points")}
      actions={points && writable ? <Button sm kind="secondary" label={t("إضافة أو خصم", "Add or take")} onClick={() => setOpen(true)} /> : undefined}
    >
      <PageState error={query.error}>
        {!points ? (
          <Loading />
        ) : (
          <div style={{ display: "grid", gap: "var(--space-3)" }}>
            {points.charging ? null : <p className="ma-help" style={{ margin: 0 }}>{t("لا تُخصم نقاط من الطلاب الآن. هذا ما سيحصل عليه عند بدء الخصم.", "Students are not charged now. This is what they get once charging starts.")}</p>}
            <Dl
              rows={[
                [t("المتاح", "Available"), <span key="t" className="ma-num">{formatNumber(points.total)}</span>],
                [points.plan ? t("من الباقة هذا الشهر", "From the plan this month") : t("المجانية هذا الشهر", "Free this month"),
                  <span key="m" className="ma-num">{t(`${formatNumber(points.monthly)} من ${formatNumber(points.month_total)}`, `${formatNumber(points.monthly)} of ${formatNumber(points.month_total)}`)}</span>],
                [t("مشتراة أو من الفريق", "Bought or from staff"), <span key="p" className="ma-num">{formatNumber(points.purchased)}</span>],
                [t("تتجدد نقاط الشهر", "Monthly points renew"), formatDate(points.refills_at)],
              ]}
            />
            {points.packs.length ? (
              <>
                <h3 className="ma-section-title" style={{ marginBlock: 0 }}>{t("الحزم المشتراة", "Bought packs")}</h3>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "var(--space-2)" }}>
                  {points.packs.map((pack) => (
                    <li key={pack.pack_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "var(--space-3)" }}>
                      <span style={{ minWidth: 0 }}>
                        <span className="ma-num">{t(`بقي ${formatNumber(pack.left)} من ${formatNumber(pack.points)}`, `${formatNumber(pack.left)} of ${formatNumber(pack.points)} left`)}</span>
                        {pack.frozen ? <strong style={{ color: "var(--danger)" }}> · {t("موقوفة", "Frozen")}</strong> : null}
                        <span className="ma-help" style={{ display: "block" }}>
                          {t("اشتُريت", "Bought")} {formatDate(pack.bought_at)} · {t("تنتهي", "Expires")} {formatDate(pack.expires_at)}
                          {pack.order_id ? <> · <AppLink className="ma-link" to={orderHref(pack.order_id)}>{t("الطلب", "Order")}</AppLink></> : null}
                        </span>
                      </span>
                      {writable && (pack.left > 0 || pack.frozen) ? (
                        <Button sm kind="ghost" label={pack.frozen ? t("إلغاء الإيقاف", "Release") : t("إيقاف", "Freeze")} onClick={() => setFreezing(pack)} />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {points.activity.length ? (
              <>
                <h3 className="ma-section-title" style={{ marginBlock: 0 }}>{t("آخر الحركات", "Latest activity")}</h3>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: "var(--space-2)" }}>
                  {points.activity.slice(0, all ? undefined : SHOWN).map((row, index) => (
                    <li key={`${row.at}-${index}`} style={{ display: "flex", justifyContent: "space-between", gap: "var(--space-3)" }}>
                      <span style={{ minWidth: 0 }}>
                        {label(row.kind, row.what)}
                        <span className="ma-help" style={{ display: "block" }}>
                          {formatDateTime(row.at)}
                          {row.note ? <> · <bdi>{row.note}</bdi></> : null}
                        </span>
                      </span>
                      <bdi dir="ltr" className="ma-num">{row.points > 0 ? "+" : "−"}{formatNumber(Math.abs(row.points))}</bdi>
                    </li>
                  ))}
                </ul>
                {!all && points.activity.length > SHOWN ? <Button sm kind="ghost" label={t("عرض المزيد", "Show more")} onClick={() => setAll(true)} /> : null}
              </>
            ) : null}
          </div>
        )}
      </PageState>
      {open && points ? <AdjustDialog customerId={customerId} points={points} onClose={() => setOpen(false)} /> : null}
      {freezing ? <FreezeDialog customerId={customerId} pack={freezing} onClose={() => setFreezing(null)} /> : null}
    </Card>
  );
}

function AdjustDialog({ customerId, points, onClose }: { customerId: string; points: AiStudentPoints; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [take, setTake] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  // One id for the dialog: a second click, or a retry after a lost reply, changes nothing.
  const [requestId] = useState(() => crypto.randomUUID());
  const value = /^\d{1,5}$/.test(amount.trim()) ? Number(amount) : 0;
  const tooMany = take && value > points.total;
  const valid = value > 0 && value <= MAX && !tooMany && reason.trim().length >= 3;
  const save = useMutation({
    mutationFn: () => adjustAiPoints(customerId, { points: take ? -value : value, reason: reason.trim(), request_id: requestId }),
    onSuccess: (data) => {
      queryClient.setQueryData(aiPointsKeys.student(customerId), data);
      toast.success(t(`تم. المتاح الآن ${formatNumber(data.total)} نقطة.`, `Done. ${formatNumber(data.total)} points are available now.`));
      onClose();
    },
  });

  return (
    <Modal
      open
      size="sm"
      onOpenChange={(value) => !value && onClose()}
      title={t("إضافة نقاط أو خصمها", "Add or take points")}
      footer={
        <FormActions>
          <Button
            kind={take ? "danger" : "primary"}
            disabled={!valid || save.isPending}
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : take ? t("خصم النقاط", "Take the points") : t("إضافة النقاط", "Add the points")}
            onClick={() => save.mutate()}
          />
          <Button kind="ghost" label={t("رجوع", "Back")} onClick={onClose} />
        </FormActions>
      }
    >
      <div className="grid gap-3">
        <p className="ma-help" style={{ margin: 0 }}>{t(`المتاح الآن: ${formatNumber(points.total)}`, `Available now: ${formatNumber(points.total)}`)}</p>
        <div className="ma-cell-flex" role="radiogroup" aria-label={t("العملية", "Action")} style={{ gap: "16px" }}>
          {[false, true].map((option) => (
            <label key={String(option)} className="ma-cell-flex" style={{ gap: "6px" }}>
              <input type="radio" name="points-action" checked={take === option} onChange={() => setTake(option)} />
              {option ? t("خصم", "Take") : t("إضافة", "Add")}
            </label>
          ))}
        </div>
        <Field
          id="points-amount"
          label={t("عدد النقاط", "Points")}
          required
          inputMode="numeric"
          dir="ltr"
          value={amount}
          onChange={setAmount}
          error={tooMany ? t("أكثر من المتاح.", "More than is available.") : amount.trim() && (value <= 0 || value > MAX) ? t(`أدخل رقمًا صحيحًا من 1 إلى ${formatNumber(MAX)}.`, `Enter a whole number from 1 to ${formatNumber(MAX)}.`) : undefined}
          hint={take ? undefined : t("تبقى صالحة سنة.", "They last a year.")}
        />
        <Field id="points-reason" type="textarea" rows={2} required label={t("السبب", "Reason")} value={reason} onChange={setReason} hint={t("يظهر للفريق فقط، ويُحفظ في سجل التدقيق.", "Only staff see it. Saved in the audit log.")} />
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      </div>
    </Modal>
  );
}

function FreezeDialog({ customerId, pack, onClose }: { customerId: string; pack: AiBoughtPack; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const frozen = !pack.frozen;
  const save = useMutation({
    mutationFn: () => freezeAiPack(customerId, pack.pack_id, { frozen, reason: reason.trim() }),
    onSuccess: (data) => {
      queryClient.setQueryData(aiPointsKeys.student(customerId), data);
      toast.success(frozen ? t("أُوقفت نقاط الحزمة.", "The pack's points are frozen.") : t("عادت نقاط الحزمة إلى الرصيد.", "The pack's points are back in the balance."));
      onClose();
    },
  });
  return (
    <Modal
      open
      size="sm"
      onOpenChange={(value) => !value && onClose()}
      title={frozen ? t("إيقاف نقاط الحزمة", "Freeze the pack's points") : t("إلغاء إيقاف الحزمة", "Release the pack")}
      footer={
        <FormActions>
          <Button
            kind={frozen ? "danger" : "primary"}
            disabled={reason.trim().length < 3 || save.isPending}
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : frozen ? t("إيقاف النقاط", "Freeze the points") : t("إلغاء الإيقاف", "Release the points")}
            onClick={() => save.mutate()}
          />
          <Button kind="ghost" label={t("رجوع", "Back")} onClick={onClose} />
        </FormActions>
      }
    >
      <div className="grid gap-3">
        <p className="ma-help" style={{ margin: 0 }}>
          {frozen
            ? t(`لن يستطيع الطالب استخدام ${formatNumber(pack.left)} نقطة حتى تلغي الإيقاف. استخدمه عند اعتراض العميل على الدفع لدى البنك.`, `The student can't use the ${formatNumber(pack.left)} points left until you release them. Use it when a payment is disputed at the bank.`)
            : t("يستطيع الطالب استخدام ما بقي من الحزمة من جديد.", "The student can use what is left of the pack again.")}
        </p>
        <Field id="freeze-reason" type="textarea" rows={2} required label={t("السبب", "Reason")} value={reason} onChange={setReason} hint={t("يظهر للفريق فقط، ويُحفظ في سجل التدقيق.", "Only staff see it. Saved in the audit log.")} />
        <ErrorAlert error={save.error} title={t("تعذّر الحفظ", "Couldn't save")} />
      </div>
    </Modal>
  );
}
