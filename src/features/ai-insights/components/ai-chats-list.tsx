import type { ReactNode } from "react";

import { aiChatsKeys, listAiChats, type AiChat, type AiChatPeriod } from "@/lib/api";
import { dateValue } from "@/lib/export/columns";
import { formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { customerHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import type { Column } from "@/components/ui/data-table";
import { Badge } from "@/components/ui/kit";
import { PagedList } from "@/components/ui/paged-list";

import { agentLabel, AGENTS, aiChatHref, INTEREST, interestLabel, MOODS } from "../labels";

/** Chats with the AI assistants, newest first. With `customerId`: one customer's, on their profile. */
export function AiChatsList({ period, customerId, productId, toolbar }: { period: AiChatPeriod; customerId?: string; productId?: string; toolbar?: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const opensCustomers = useCan("customers.read");
  const titles = (row: AiChat) => row.products.map((product) => product.title ?? product.slug);

  const columns: Column<AiChat>[] = [
    {
      key: "chat",
      header: t("المحادثة", "Chat"),
      exportValue: (row) => row.summary ?? "",
      cell: (row) => (
        <div style={{ whiteSpace: "normal", minWidth: "16rem" }}>
          <AppLink className="ma-link" to={aiChatHref(row)}>{agentLabel(row.agent)[lang]}</AppLink>
          <div className="ma-cell-sub" dir="auto" style={{ overflowWrap: "anywhere" }}>{row.summary ?? t("لم تُقيَّم بعد", "Not reviewed yet")}</div>
        </div>
      ),
    },
    ...(customerId
      ? []
      : [{
          key: "customer",
          header: t("العميل", "Customer"),
          exportValue: (row: AiChat) => row.customer_email ?? (row.customer_id ? "" : t("زائر", "Guest")),
          cell: (row: AiChat) => {
            if (!row.customer_id) return t("زائر", "Guest");
            const email = <bdi>{row.customer_email ?? "—"}</bdi>;
            return opensCustomers ? <AppLink className="ma-link ma-link--plain" to={customerHref(`b2c:${row.customer_id}`)}>{email}</AppLink> : email;
          },
        }]),
    {
      key: "mood",
      header: t("حال العميل", "Customer mood"),
      exportValue: (row) => MOODS[row.mood ?? ""]?.label[lang] ?? "",
      cell: (row) => (
        <>
          <Badge def={MOODS[row.mood ?? ""]} />
          {row.unanswered ? <div className="ma-cell-sub">{t("لم يجد إجابة", "Not answered")}</div> : null}
          {row.wrong_claim ? <div className="ma-cell-sub">{t("سعر أو قاعدة خاطئة", "Wrong price or rule")}</div> : null}
          {!row.mood && !row.unanswered ? "—" : null}
        </>
      ),
    },
    { key: "last_at", header: t("آخر رسالة", "Last message"), exportKind: "datetime", exportValue: (row) => dateValue(row.last_at), cell: (row) => <span className="ma-num" style={{ whiteSpace: "nowrap" }}>{formatDateTime(row.last_at)}</span> },
    {
      key: "products",
      header: t("المنتجات", "Products"),
      exportValue: (row) => titles(row).join(" · "),
      cell: (row) => {
        const [first, ...rest] = titles(row);
        if (!first) return "—";
        return <div style={{ whiteSpace: "normal", minWidth: "10rem" }}><bdi>{first}</bdi>{rest.length ? <div className="ma-cell-sub">{t(`و${formatNumber(rest.length)} غيره`, `and ${formatNumber(rest.length)} more`)}</div> : null}</div>;
      },
    },
    { key: "interest", header: t("اهتمام بالشراء", "Buying interest"), exportValue: (row) => (row.buying_interest ? interestLabel(row.buying_interest)[lang] : ""), cell: (row) => interestLabel(row.buying_interest)[lang] },
    { key: "messages", header: t("الرسائل", "Messages"), align: "end", exportKind: "number", exportValue: (row) => row.messages, cell: (row) => <span className="ma-num">{formatNumber(row.messages)}</span> },
    { key: "tokens", header: t("التوكنز", "Tokens"), align: "end", exportKind: "number", exportValue: (row) => row.tokens, cell: (row) => <span className="ma-num">{formatNumber(row.tokens)}</span> },
  ];

  return (
    <PagedList<AiChat>
      queryKeyBase={aiChatsKeys.list}
      scope={{ period, customerId, productId }}
      fetchPage={({ query, limit, offset, filters }) =>
        listAiChats({
          ...period,
          customer_id: customerId,
          product_id: productId,
          q: query,
          agent: filters.agent || undefined,
          mood: filters.mood || undefined,
          interest: filters.interest || undefined,
          unanswered: filters.answered === "no" || undefined,
          wrong_claim: filters.answered === "wrong" || undefined,
          asked: filters.asked === "typed" || filters.asked === "buttons" ? filters.asked : undefined,
          guest: filters.who ? filters.who === "guest" : undefined,
          limit,
          offset,
        })
      }
      columns={columns}
      searchPlaceholder={customerId ? undefined : t("ابحث ببريد العميل…", "Search by customer email…")}
      filters={[
        { key: "agent", label: t("كل المساعدين", "All assistants"), options: AGENTS.map((agent) => ({ value: agent.id, label: agent.label[lang] })) },
        { key: "mood", label: t("كل الحالات", "Any mood"), options: Object.entries(MOODS).map(([value, def]) => ({ value, label: def.label[lang] })) },
        { key: "interest", label: t("أي اهتمام بالشراء", "Any buying interest"), options: Object.entries(INTEREST).map(([value, label]) => ({ value, label: label[lang] })) },
        { key: "answered", label: t("كل الإجابات", "Any answer"), options: [{ value: "no", label: t("لم يجد إجابة", "Not answered") }, { value: "wrong", label: t("سعر أو قاعدة خاطئة", "Wrong price or rule") }] },
        { key: "asked", label: t("كل الأسئلة", "Any question"), options: [{ value: "typed", label: t("كتبها العميل", "Written by the customer") }, { value: "buttons", label: t("أسئلة جاهزة فقط", "Ready questions only") }] },
        ...(customerId ? [] : [{ key: "who", label: t("الجميع", "Everyone"), options: [{ value: "customer", label: t("عملاء مسجلون", "Signed-in customers") }, { value: "guest", label: t("زوار", "Guests") }] }]),
      ]}
      toolbar={toolbar}
      empty={customerId ? t("لا محادثات لهذا العميل خلال سنة.", "This customer has had no chats in the last year.") : t("لا محادثات بهذه الفلاتر.", "No chats match these filters.")}
      exportConfig={{ filename: customerId ? `ai-chats-${customerId.slice(0, 8)}` : `ai-chats-${period.start}-${period.end}`, title: t("محادثات الذكاء الاصطناعي", "AI chats"), fetchSize: 100 }}
    />
  );
}
