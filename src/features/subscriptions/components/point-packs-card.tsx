import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { aiPointsKeys, aiPointsQueries, saveAiPack, type AiPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { formatMinor, formatNumber } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Alert, Badge, Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/components/ui/toast";

/** What the API accepts. One point covers $0.0025 of model cost. */
const STEP = 50;
const MAX_POINTS = 100_000;
const MIN_CENTS = 100;
const MAX_CENTS = 100_000;

/** The point packs on sale: price, points, sales, and the most model cost each can cause. */
export function PointPacksCard({ writable }: { writable: boolean }) {
  const t = useT();
  const query = useQuery(aiPointsQueries.packs());
  const [editing, setEditing] = useState<AiPack | "new" | null>(null);
  return (
    <section aria-labelledby="point-packs" style={{ marginBlockStart: "var(--space-6)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "var(--space-3)" }}>
        <h2 id="point-packs" style={{ marginBlock: "0 var(--space-1)" }}>{t("حزم النقاط", "Point packs")}</h2>
        {writable && query.data ? <Button sm kind="secondary" label={t("حزمة جديدة", "New pack")} onClick={() => setEditing("new")} /> : null}
      </div>
      <p className="ma-help" style={{ marginBlock: "0 var(--space-3)" }}>
        {t("يشتريها الطالب بالبطاقة عندما لا تكفي نقاط الشهر. تُضاف الضريبة عند الدفع، وتبقى النقاط صالحة 12 شهرًا.", "Students buy them by card when the monthly points are not enough. VAT is added at checkout, and the points last 12 months.")}
      </p>
      {query.data && !query.data.charging ? (
        <Alert kind="info" title={t("الحزم لا تظهر للطلاب الآن", "Students don't see the packs now")}>
          {t("يبدأ بيعها عند بدء خصم النقاط.", "They go on sale once charging starts.")}
        </Alert>
      ) : null}
      <ErrorAlert error={query.error} title={t("تعذّر تحميل الحزم", "Couldn't load the packs")} />
      {query.isLoading ? <Loading /> : null}
      {query.data ? (
        <Card flush>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("النقاط", "Points")}</TableHead>
                <TableHead>{t("السعر قبل الضريبة", "Price before VAT")}</TableHead>
                <TableHead>{t("أقصى تكلفة للنموذج", "Highest model cost")}</TableHead>
                <TableHead>{t("المبيعات", "Sold")}</TableHead>
                <TableHead>{t("الحالة", "Status")}</TableHead>
                {writable ? <TableHead aria-label={t("إجراءات", "Actions")} /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {query.data.packs.map((pack) => (
                <TableRow key={pack.pack_id}>
                  <TableCell><strong className="ma-num">{formatNumber(pack.points)}</strong></TableCell>
                  <TableCell><span className="ma-num">{formatMinor(pack.price_minor, pack.currency_code)}</span></TableCell>
                  <TableCell><span className="ma-num">{t(`${formatNumber(pack.cost_percent)}% من السعر`, `${formatNumber(pack.cost_percent)}% of the price`)}</span></TableCell>
                  <TableCell><span className="ma-num">{formatNumber(pack.sold)}</span></TableCell>
                  <TableCell>
                    <Badge def={pack.active ? { label: { ar: "معروضة", en: "On sale" }, tone: "success" } : { label: { ar: "متوقفة", en: "Off sale" }, tone: "neutral" }} />
                  </TableCell>
                  {writable ? (
                    <TableCell>
                      <Button sm kind="ghost" label={t("تعديل", "Edit")} aria-label={t(`تعديل حزمة ${formatNumber(pack.points)} نقطة`, `Edit the ${formatNumber(pack.points)}-point pack`)} onClick={() => setEditing(pack)} />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ) : null}
      {editing ? <PackDialog pack={editing === "new" ? null : editing} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

function PackDialog({ pack, onClose }: { pack: AiPack | null; onClose: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [points, setPoints] = useState(pack ? String(pack.points) : "");
  const [price, setPrice] = useState(pack ? String(pack.price_minor / 100) : "");
  const [active, setActive] = useState(pack?.active ?? true);
  const count = /^\d{1,6}$/.test(points.trim()) ? Number(points) : 0;
  const cents = /^\d{1,4}(\.\d{1,2})?$/.test(price.trim()) ? Math.round(Number(price) * 100) : 0;
  const pointsOk = count >= STEP && count <= MAX_POINTS && count % STEP === 0;
  const priceOk = cents >= MIN_CENTS && cents <= MAX_CENTS;
  const save = useMutation({
    mutationFn: () => saveAiPack(pack?.pack_id ?? null, { points: count, price_minor: cents, active }),
    onSuccess: (data) => {
      queryClient.setQueryData(aiPointsKeys.packs(), data);
      toast.success(t("تم الحفظ. الطلبات السابقة لا تتغير.", "Saved. Earlier orders don't change."));
      onClose();
    },
  });
  return (
    <Modal
      open
      size="sm"
      onOpenChange={(value) => !value && onClose()}
      title={pack ? t("تعديل الحزمة", "Edit the pack") : t("حزمة جديدة", "New pack")}
      footer={
        <FormActions>
          <Button kind="primary" disabled={!pointsOk || !priceOk || save.isPending} label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")} onClick={() => save.mutate()} />
          <Button kind="ghost" label={t("رجوع", "Back")} onClick={onClose} />
        </FormActions>
      }
    >
      <div className="grid gap-3">
        <Field
          id="pack-points"
          label={t("عدد النقاط", "Points")}
          required
          inputMode="numeric"
          dir="ltr"
          value={points}
          onChange={setPoints}
          error={points.trim() && !pointsOk ? t(`من ${STEP} إلى ${formatNumber(MAX_POINTS)}، بمضاعفات ${STEP}.`, `From ${STEP} to ${formatNumber(MAX_POINTS)}, in steps of ${STEP}.`) : undefined}
        />
        <Field
          id="pack-price"
          label={t("السعر بالدولار قبل الضريبة", "Price in dollars, before VAT")}
          required
          inputMode="decimal"
          dir="ltr"
          value={price}
          onChange={setPrice}
          error={price.trim() && !priceOk ? t("من 1 إلى 1000 دولار.", "From $1 to $1,000.") : undefined}
        />
        <label className="ma-cell-flex" style={{ gap: "6px" }}>
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
          {t("معروضة للبيع", "On sale")}
        </label>
        <ErrorAlert
          error={save.error instanceof ApiError && save.error.status === 422 ? t("السعر لا يغطي تكلفة النموذج. ارفع السعر أو قلّل النقاط.", "The price does not cover the model cost. Raise the price or lower the points.") : save.error}
          title={t("تعذّر الحفظ", "Couldn't save")}
        />
      </div>
    </Modal>
  );
}
