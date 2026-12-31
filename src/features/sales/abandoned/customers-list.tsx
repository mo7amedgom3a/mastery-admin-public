import { useState, type ReactNode } from "react";

import { abandonedKeys, listAbandoned, type AbandonedCustomer, type AbandonedParams, type AbandonedView, type CampaignAudience } from "@/lib/api";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { formatUsdAmount, usdAmount, usdCurrency } from "@/lib/usd";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref, orderHref } from "@/lib/refs";
import { badgeLabel, dateValue } from "@/lib/export/columns";
import { orderStatusBadge, paymentProviderLabel } from "@/lib/status";
import { AppLink } from "@/components/ui/app-link";
import type { Column } from "@/components/ui/data-table";
import { Badge, Button } from "@/components/ui/kit";
import { PagedList, SearchBox } from "@/components/ui/paged-list";
import { SelectField } from "@/components/ui/select";
import { UNPAID } from "@/features/emails/campaigns";
import { VIEW_LABEL, refusalLabel, typeLabel } from "./labels";
import { MessageDialog } from "./message-dialog";
import { WhatsappCell } from "./whatsapp-number";

const ALL = "all";
const TYPES = ["subscription", "course", "diploma", "live_diploma", "package", "bundle", "consultation", "ai_points"];
/** A campaign takes at most this many picked customers. */
const MAX_PICKED = 500;

const EMPTY: Record<AbandonedView, { ar: string; en: string }> = {
  unpaid: { ar: "لا طلبات غير مدفوعة بهذه الفلاتر.", en: "No unpaid orders match." },
  recovered: { ar: "لم يدفع أحد بعد محاولة فاشلة بهذه الفلاتر.", en: "Nobody who paid after a failed try matches." },
  cart: { ar: "لا سلات متروكة بهذه الفلاتر.", en: "No abandoned carts match." },
  wishlist: { ar: "لا منتجات في المفضلة بهذه الفلاتر.", en: "No wishlists match." },
};

/** What the customer pressed under «ما الذي أوقفك؟» when they came back without paying. */
const ANSWER_LABEL: Record<NonNullable<NonNullable<AbandonedCustomer["order"]>["answer"]>, { ar: string; en: string }> = {
  price: { ar: "المبلغ كبير دفعة واحدة", en: "Too much at once" },
  payment: { ar: "واجه مشكلة في الدفع", en: "Trouble paying" },
  unsure: { ar: "غير متأكد أنه يناسبه", en: "Not sure it fits" },
  later: { ar: "سيدفع لاحقًا", en: "Paying later" },
};

/** The list as a campaign's filters, so the message goes to whoever still matches when it is sent. */
function audienceOf({ view, days, status, tries, product_type }: AbandonedParams): CampaignAudience {
  const types = product_type ? [product_type] : [];
  if (view === "cart" || view === "wishlist") return { basket: view, basket_days: days, basket_product_types: types };
  return { order_statuses: status ? [status] : UNPAID, order_days: days, orders_min: tries ?? 1, product_types: types };
}

export function CustomersList({ view, days }: { view: AbandonedView; days: number }) {
  const t = useT();
  const lang = useLang();
  const canEmail = useCan("emailCampaigns.write");
  const canSendWhatsapp = useCan("whatsapp.send");
  const canReadWhatsapp = useCan("whatsapp.read");
  const canMessage = canEmail || (canSendWhatsapp && canReadWhatsapp);
  const canOrders = useCan("orders.read");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(ALL);
  const [tries, setTries] = useState("1");
  const [type, setType] = useState(ALL);
  const [sort, setSort] = useState<"recent" | "tries">("recent");
  const [picked, setPicked] = useState<AbandonedCustomer[]>([]);
  const [writing, setWriting] = useState<CampaignAudience | null>(null);
  const orders = view === "unpaid" || view === "recovered";

  const params: AbandonedParams = {
    view,
    days,
    status: view === "unpaid" && status !== ALL ? status : undefined,
    tries: orders && tries !== "1" ? Number(tries) : undefined,
    product_type: type === ALL ? undefined : type,
    q: q || undefined,
    sort,
  };
  // A pick from another filter would be a surprise in the message, so it is dropped with the filter.
  const change = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPicked([]);
  };
  const [shownDays, setShownDays] = useState(days);
  if (shownDays !== days) {
    setShownDays(days);
    setPicked([]);
  }
  const isPicked = (row: AbandonedCustomer) => picked.some((item) => item.customer_id === row.customer_id);
  const toggle = (row: AbandonedCustomer) => setPicked((current) => (isPicked(row) ? current.filter((item) => item.customer_id !== row.customer_id) : [...current, row].slice(0, MAX_PICKED)));
  const setNumber = (id: string, whatsapp: AbandonedCustomer["whatsapp"]) => setPicked((current) => current.map((item) => (item.customer_id === id ? { ...item, whatsapp } : item)));

  const column = (key: string, header: string, cell: (row: AbandonedCustomer) => ReactNode, more: Partial<Column<AbandonedCustomer>> = {}): Column<AbandonedCustomer> => ({ key, header, cell, ...more });
  const columns: Column<AbandonedCustomer>[] = [
    ...(canMessage
      ? [column("pick", "", (row) => (
          <input type="checkbox" aria-label={t(`اختيار ${row.full_name || row.email}`, `Select ${row.full_name || row.email}`)} checked={isPicked(row)} onChange={() => toggle(row)} />
        ), { width: "36px", exportable: false })]
      : []),
    column("customer", t("العميل", "Customer"), (row) => (
      <div className="ma-em-type">
        <AppLink to={customerHref(`b2c:${row.customer_id}`)}>{row.full_name || row.email}</AppLink>
        <small><bdi>{row.email}</bdi></small>
        {row.phone ? <small><a href={`tel:${row.phone}`} dir="ltr">{row.phone}</a></small> : null}
        <span className="ma-em-chips">
          {row.subscriber ? <Badge def={{ label: { ar: "مشترك", en: "Subscriber" }, tone: "success" }} /> : null}
          {row.opted_out ? <Badge def={{ label: { ar: "أوقف الرسائل", en: "Opted out" }, tone: "neutral" }} /> : null}
        </span>
      </div>
    ), { exportValue: (row) => row.full_name ?? "", essential: true }),
    column("whatsapp", t("واتساب", "WhatsApp"), (row) => <WhatsappCell customer={row} onSaved={(next) => setNumber(row.customer_id, next)} />, { exportValue: (row) => row.whatsapp?.number ?? "" }),
    orders
      ? column("order", view === "recovered" ? t("ما اشتراه", "What they bought") : t("الطلب", "Order"), ({ order }) =>
          order ? (
            <div className="ma-em-type">
              {canOrders ? <AppLink to={orderHref(`b2c:${order.order_id}`)}>{order.title || "—"}</AppLink> : <span>{order.title || "—"}</span>}
              <small>{[t(typeLabel(order.product_type).ar, typeLabel(order.product_type).en), order.coupon].filter(Boolean).join(" · ")}</small>
            </div>
          ) : "—", { exportValue: (row) => row.order?.title ?? "" })
      : column("products", t("المنتجات", "Products"), (row) => (
          <div className="ma-em-type">
            {row.products.slice(0, 3).map((product) => (
              <span key={product.product_id}>
                {product.title || "—"} <small>{t(typeLabel(product.product_type).ar, typeLabel(product.product_type).en)}{product.amount === null ? null : <> · <bdi>{formatUsdAmount(product.amount, product)}</bdi></>}</small>
              </span>
            ))}
            {row.products.length > 3 ? <small>{t(`و${formatNumber(row.products.length - 3)} غيرها`, `and ${formatNumber(row.products.length - 3)} more`)}</small> : null}
          </div>
        ), { exportValue: (row) => row.products.map((product) => product.title).join("، ") }),
    ...(orders
      ? [column("amount", t("المبلغ", "Amount"), ({ order }) => (order ? formatUsdAmount(order.amount, order) : "—"), {
          align: "end", exportKind: "money", exportValue: ({ order }) => (order ? usdAmount(order.amount, order) : null), exportCurrency: ({ order }) => order && usdCurrency(order),
        })]
      : []),
    ...(view === "unpaid"
      ? [column("status", t("أين توقف", "Where they stopped"), ({ order }) =>
          order ? (
            <div className="ma-em-type">
              <span><Badge def={orderStatusBadge(order.status)} /></span>
              <small>
                {order.failure_code
                  ? t(refusalLabel(order.failure_code, order.failure_message).ar, refusalLabel(order.failure_code, order.failure_message).en)
                  : order.provider ? t(`لم يكمل صفحة ${paymentProviderLabel(order.provider, "ar")}`, `Didn't finish the ${paymentProviderLabel(order.provider, "en")} page`) : null}
              </small>
              {order.answer ? (
                <span>
                  <Badge def={{ label: ANSWER_LABEL[order.answer], tone: "info" }} />
                  {order.remind_at ? <small> {t(`تذكير ${formatDate(order.remind_at)}`, `Reminder ${formatDate(order.remind_at)}`)}</small> : null}
                </span>
              ) : null}
            </div>
          ) : "—", { exportValue: ({ order }) => (order?.failure_code ? refusalLabel(order.failure_code, order.failure_message)[lang] : badgeLabel(orderStatusBadge(order?.status), lang)) })]
      : []),
    ...(orders
      ? [column("tries", t("محاولات لم تنجح", "Failed tries"), (row) => <strong>{formatNumber(row.tries)}</strong>, { exportKind: "number", exportValue: (row) => row.tries })]
      : []),
    column("at", view === "recovered" ? t("دفع في", "Paid") : orders ? t("آخر محاولة", "Last try") : t("آخر إضافة", "Last added"), (row) => (
      <div className="ma-em-type">
        <span className="ma-em-stat">{formatDateTime(row.at)}</span>
        {row.just_now ? <span><Badge def={{ label: { ar: "قبل أقل من ساعتين", en: "Under 2 hours ago" }, tone: "warning" }} /></span> : null}
        {row.first_try_at ? <small>{t(`أول محاولة ${formatDate(row.first_try_at)}`, `First try ${formatDate(row.first_try_at)}`)}</small> : null}
      </div>
    ), { exportKind: "datetime", exportValue: (row) => dateValue(row.at) }),
    column("email", t("آخر رسالة", "Last e-mail"), (row) => (
      <div className="ma-em-type">
        <span className="ma-em-stat">{row.last_email_at ? formatDate(row.last_email_at) : t("لم تصله رسالة", "None yet")}</span>
        {row.emailed ? <small>{t("وصلته رسالة قبل الدفع", "Got an e-mail before paying")}</small> : null}
      </div>
    ), { exportKind: "date", exportValue: (row) => dateValue(row.last_email_at) }),
  ];

  const everyone = view !== "recovered" && !q;
  return (
    <>
      <PagedList
        queryKeyBase={[...abandonedKeys.customers(), view]}
        scope={params}
        fetchPage={({ limit, offset }) => listAbandoned({ ...params, limit, offset })}
        columns={columns}
        empty={t(EMPTY[view].ar, EMPTY[view].en)}
        exportConfig={{
          filename: `abandoned-${view}`,
          title: t(`السلات المتروكة: ${VIEW_LABEL[view].ar}`, `Abandoned carts: ${VIEW_LABEL[view].en}`),
          fetchSize: 200,
          describe: () => [t(`آخر ${days} يومًا`, `Last ${days} days`), ...(q ? [`${t("بحث", "Search")}: ${q}`] : [])],
          extraColumns: [
            { key: "email_address", header: t("البريد", "E-mail"), value: (row) => row.email },
            { key: "phone", header: t("الجوال", "Phone"), value: (row) => row.phone },
          ],
        }}
        toolbar={
          <>
            <SearchBox placeholder={t("ابحث بالاسم أو البريد أو الجوال", "Search by name, e-mail or phone")} value={text} onChange={setText} onSubmit={change((value: string) => setQ(value.trim()))} />
            {view === "unpaid" ? (
              <SelectField
                label={t("حالة الطلب", "Order status")}
                value={status}
                onChange={change(setStatus)}
                options={[{ value: ALL, label: t("كل الحالات", "Any status") }, ...UNPAID.map((value) => ({ value, label: badgeLabel(orderStatusBadge(value), lang) }))]}
              />
            ) : null}
            {orders ? (
              <SelectField
                label={t("عدد المحاولات", "Number of tries")}
                value={tries}
                onChange={change(setTries)}
                options={[
                  { value: "1", label: t("أي عدد من المحاولات", "Any number of tries") },
                  { value: "2", label: t("محاولتان أو أكثر", "2 tries or more") },
                  { value: "3", label: t("3 محاولات أو أكثر", "3 tries or more") },
                  { value: "5", label: t("5 محاولات أو أكثر", "5 tries or more") },
                ]}
              />
            ) : null}
            <SelectField
              label={t("نوع المنتج", "Kind of product")}
              value={type}
              onChange={change(setType)}
              options={[{ value: ALL, label: t("كل المنتجات", "All products") }, ...TYPES.map((value) => ({ value, label: typeLabel(value)[lang] }))]}
            />
            <SelectField
              label={t("الترتيب", "Sort")}
              value={sort}
              onChange={(value) => setSort(value as "recent" | "tries")}
              options={[
                { value: "recent", label: t("الأحدث أولًا", "Newest first") },
                { value: "tries", label: orders ? t("الأكثر محاولات", "Most tries") : t("الأكثر منتجات", "Most products") },
              ]}
            />
            {canMessage && picked.length ? (
              <>
                <Button
                  kind="primary"
                  icon="send"
                  label={t(`راسل المحددين (${formatNumber(picked.length)})`, `Message selected (${formatNumber(picked.length)})`)}
                  onClick={() => {
                    const ids = picked.map((row) => row.customer_id);
                    setWriting(view === "recovered" ? { mode: "list", customer_ids: ids } : { ...audienceOf(params), among: ids });
                  }}
                />
                <Button kind="ghost" label={t("إلغاء التحديد", "Clear")} onClick={() => setPicked([])} />
              </>
            ) : canMessage && everyone ? (
              <Button icon="send" label={t("راسل كل القائمة", "Message the whole list")} onClick={() => setWriting(audienceOf(params))} />
            ) : null}
          </>
        }
      />
      {writing ? <MessageDialog view={view} audience={writing} picked={picked} onNumber={setNumber} onClose={() => setWriting(null)} /> : null}
    </>
  );
}
