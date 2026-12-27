import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { lmsSyncQueries, type LmsSyncEvent } from "@/lib/api";
import type { Label } from "@/config/navigation";
import { formatDateTime } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Badge, Card, Empty, ErrorAlert, Loading } from "@/components/ui/kit";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

import { DIRECTION_BADGE } from "./shared";
import { SHORT_LIST, ShowAll } from "./show-all";

const ACTION_LABEL: Record<string, Label> = {
  created: { ar: "منتج جديد", en: "New product" },
  create: { ar: "منتج جديد", en: "New product" },
  updated: { ar: "تحديث", en: "Updated" },
  deleted: { ar: "إيقاف أو حذف", en: "Unpublished or removed" },
  content_added: { ar: "دروس أو محتوى جديد", en: "New lessons or content" },
  content_filled: { ar: "استكمال بيانات ناقصة", en: "Missing details filled in" },
  content_drift: { ar: "محتوى مختلف، بقي محتوى الموقع", en: "Content differs; the site's was kept" },
  price_drift: { ar: "سعر مختلف، بقي سعر الموقع", en: "Price differs; the site's was kept" },
  conflict: { ar: "تعارض، بقيت نسخة الموقع", en: "Conflict; the site's version was kept" },
  matched: { ar: "رُبط بمنتج موجود", en: "Linked to an existing product" },
  push: { ar: "إرسال إلى LMS", en: "Sent to the LMS" },
};

/** The latest catalog changes, newest first. */
export function EventsCard() {
  const t = useT();
  const events = useQuery(lmsSyncQueries.events());
  const [all, setAll] = useState(false);
  return (
    <Card flush title={t("آخر تغييرات الكتالوج", "Latest catalog changes")}
      actions={<ShowAll total={events.data?.length ?? 0} open={all} onToggle={() => setAll(!all)} />}>
      {events.isLoading ? <Loading /> : null}
      <ErrorAlert error={events.error} />
      {events.data?.length === 0 ? <Empty icon="history" text={t("لا تغييرات بعد.", "No changes yet.")} /> : null}
      {events.data?.length ? (
        <Table data-testid="lms-sync-events">
          <TableHeader>
            <TableRow>
              <TableHead>{t("الوقت", "Time")}</TableHead>
              <TableHead>{t("المنتج", "Product")}</TableHead>
              <TableHead>{t("التغيير", "Change")}</TableHead>
              <TableHead>{t("الاتجاه", "Direction")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>{(all ? events.data : events.data.slice(0, SHORT_LIST)).map((row) => <EventRow key={row.event_id} row={row} />)}</TableBody>
        </Table>
      ) : null}
    </Card>
  );
}

function EventRow({ row }: { row: LmsSyncEvent }) {
  const t = useT();
  const action = ACTION_LABEL[row.action];
  return (
    <TableRow>
      <TableCell>{formatDateTime(row.created_at)}</TableCell>
      <TableCell>
        {row.product_title ?? "—"}
        {row.legacy_id != null ? <div className="ma-cell-sub"><bdi dir="ltr">LMS #{row.legacy_id}</bdi></div> : null}
      </TableCell>
      <TableCell>{action ? t(action.ar, action.en) : <bdi dir="ltr">{row.action.replace(/_/g, " ")}</bdi>}</TableCell>
      <TableCell><Badge def={DIRECTION_BADGE[row.direction === "outbound" ? "b2c_to_lms" : "lms_to_b2c"]} /></TableCell>
    </TableRow>
  );
}
