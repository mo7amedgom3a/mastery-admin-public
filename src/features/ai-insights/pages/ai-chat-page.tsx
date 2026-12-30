import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { aiChatsQueries, type AiChat, type AiChatDetail, type AiChatMessage } from "@/lib/api";
import { formatAmount, formatDateTime, formatNumber } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { productTypeLabel } from "@/lib/product-types";
import { customerHref, productHref } from "@/lib/refs";
import { AppLink } from "@/components/ui/app-link";
import { Badge, Card, Dl, Empty, Loading, PageHead } from "@/components/ui/kit";
import { PageState } from "@/components/ui/primitives";
import { AgentMarkdown } from "@/features/agents/components/agent-markdown";
import { countryName } from "@/features/customers/posthog-events";
import { usd } from "@/features/subscriptions/study-usage";

import { agentLabel, AI_CHATS_PATH, answeredLabel, interestLabel, MOODS, objectionLabel } from "../labels";

const FAILED: Record<string, { ar: string; en: string }> = {
  cancelled: { ar: "أوقف الطالب الرد", en: "The student stopped the reply" },
  running: { ar: "الرد قيد الكتابة", en: "The reply is being written" },
};

/** One chat with an AI assistant: the text beside who the customer is, how they were and what came of it. */
export default function AiChatPage() {
  const t = useT();
  const lang = useLang();
  const { agent = "", id = "" } = useParams<{ agent: string; id: string }>();
  const query = useQuery(aiChatsQueries.chat(agent, id));
  const detail = query.data;
  const chat = detail?.chat;

  return (
    <>
      <PageHead
        back={{ href: AI_CHATS_PATH, label: t("محادثات الذكاء الاصطناعي", "AI chats") }}
        title={t(`محادثة مع ${agentLabel(agent).ar}`, `Chat with the ${agentLabel(agent).en.toLowerCase()}`)}
        status={chat ? <Badge def={MOODS[chat.mood ?? ""]} /> : null}
        sub={chat ? <span className="ma-num">{formatDateTime(chat.started_at)}</span> : null}
      />
      <PageState error={query.error}>
        {detail && chat ? (
          <div className="ma-cols ma-cols--main-side">
            <Card title={t("المحادثة", "Chat")} actions={<span className="ma-help">{t(`${formatNumber(chat.messages)} رسالة`, `${formatNumber(chat.messages)} messages`)}</span>}>
              {chat.messages > detail.messages.filter((message) => message.role === "customer").length && detail.messages.length >= 400 ? <p className="ma-help">{t("تظهر أحدث الرسائل فقط.", "Only the newest messages are shown.")}</p> : null}
              {detail.messages.length ? (
                <div className="ma-chat__thread" style={{ paddingInline: 0 }}>
                  {detail.messages.map((message) => <Message key={message.id} message={message} agentName={agentLabel(agent)[lang]} />)}
                </div>
              ) : (
                <Empty icon="message" text={t("لا رسائل في هذه المحادثة.", "This chat has no messages.")} />
              )}
            </Card>
            <Side detail={detail} />
          </div>
        ) : (
          <Loading />
        )}
      </PageState>
    </>
  );
}

function Message({ message, agentName }: { message: AiChatMessage; agentName: string }) {
  const t = useT();
  const lang = useLang();
  const mine = message.role === "agent";
  const used = [
    message.tokens ? t(`${formatNumber(message.tokens)} توكن`, `${formatNumber(message.tokens)} tokens`) : null,
    message.cost_usd ? usd(message.cost_usd) : null,
    message.latency_ms ? t(`${(message.latency_ms / 1000).toFixed(1)} ثانية`, `${(message.latency_ms / 1000).toFixed(1)} s`) : null,
    message.models?.join(", ") || null,
  ].filter(Boolean);
  const failed = message.failed ? (FAILED[message.failed] ?? { ar: "تعذّر الرد", en: "The reply failed" })[lang] : null;
  const lessons = [...new Set((message.citations ?? []).map((item) => item.lesson ?? item.title).filter(Boolean))];
  // Planner choices are objects with a label; the others are plain text.
  const options = (message.options ?? []).map((option) => (typeof option === "string" ? option : ((option as { label?: string } | null)?.label ?? ""))).filter(Boolean);
  return (
    <div className={`ma-chat__msg ma-chat__msg--${message.role} is-new-group`}>
      <div className="ma-chat__col">
        <div className="ma-chat__meta-line">
          <span className="ma-chat__sender">{mine ? agentName : t("العميل", "Customer")}</span>
          <span className="ma-num">{formatDateTime(message.at)}</span>
        </div>
        {message.text ? <div className="ma-chat__bubble" dir="auto">{mine ? <AgentMarkdown text={message.text} /> : message.text}</div> : null}
        {message.button ? <p className="ma-help">{t("سؤال جاهز ضغط عليه", "A ready question they clicked")}</p> : null}
        {failed ? <p className="ma-help">{failed}</p> : null}
        {!message.text && !failed ? <p className="ma-help">{t("رد بلا نص.", "A reply without text.")}</p> : null}
        {lessons.length ? <p className="ma-help" dir="auto">{t("من الدروس: ", "From the lessons: ")}{lessons.join(" · ")}</p> : null}
        {options.length ? <p className="ma-help" dir="auto">{t("اقترح: ", "Offered: ")}{options.join(" · ")}</p> : null}
        {used.length ? <p className="ma-help"><bdi>{used.join(" · ")}</bdi></p> : null}
      </div>
    </div>
  );
}

function Side({ detail }: { detail: AiChatDetail }) {
  const t = useT();
  const lang = useLang();
  const opensCustomers = useCan("customers.read");
  const { chat, messages, bought_after: bought } = detail;
  const name = <bdi>{chat.customer_name || chat.customer_email || t("ملف العميل", "Customer profile")}</bdi>;
  const cost = messages.reduce((sum, message) => sum + (message.cost_usd ?? 0), 0);
  return (
    <div style={{ display: "grid", gap: "var(--space-4)", minWidth: 0 }}>
      <Card title={t("العميل", "Customer")}>
        {chat.customer_id ? (
          <>
            {opensCustomers ? <AppLink className="ma-link" to={customerHref(`b2c:${chat.customer_id}`)}>{name}</AppLink> : name}
            {chat.customer_name && chat.customer_email ? <div className="ma-help"><bdi>{chat.customer_email}</bdi></div> : null}
          </>
        ) : (
          t("زائر لم يسجّل الدخول", "A guest who wasn't signed in")
        )}
      </Card>
      <Review chat={chat} />
      <Card title={t("المنتجات", "Products")}>
        {chat.products.length ? (
          <Dl
            rows={chat.products.map((product) => [
              product.on_page ? (chat.agent === "study" ? t("الدورة التي اختارها", "The course they chose") : t("فُتحت من صفحته", "Opened from its page")) : productTypeLabel(product.product_type)[lang],
              <AppLink key={product.product_id} className="ma-link" to={productHref(`b2c:${product.product_id}`)}><bdi>{product.title ?? product.slug}</bdi></AppLink>,
            ])}
          />
        ) : (
          <p className="ma-help">{t("لم تتناول المحادثة منتجًا محددًا.", "The chat was not about a specific product.")}</p>
        )}
      </Card>
      <Card title={t("ما اشتراه خلال أسبوع بعدها", "Bought within a week after")}>
        {bought.length ? (
          <Dl
            rows={bought.map((order) => [
              <span key="at" className="ma-num">{formatDateTime(order.at)}</span>,
              <span key="what"><bdi>{order.title ?? "—"}</bdi> <span className="ma-num">{formatAmount(Number(order.total_amount), order.currency_code)}</span></span>,
            ])}
          />
        ) : (
          <p className="ma-help">{chat.customer_id ? t("لم يشترِ شيئًا.", "Nothing.") : t("لا تُعرف مشتريات الزائر.", "A guest's purchases are not known.")}</p>
        )}
      </Card>
      <Card title={t("التوكنز والتكلفة", "Tokens and cost")}>
        <Dl
          rows={[
            [t("التوكنز", "Tokens"), <span key="t" className="ma-num">{formatNumber(chat.tokens)}</span>],
            [t("التكلفة", "Cost"), <span key="c" className="ma-num">{cost ? usd(cost) : "—"}</span>],
            [t("آخر رسالة", "Last message"), <span key="l" className="ma-num">{formatDateTime(chat.last_at)}</span>],
          ]}
        />
      </Card>
      <Recordings chat={chat} />
    </div>
  );
}

function Review({ chat }: { chat: AiChat }) {
  const t = useT();
  const lang = useLang();
  return (
    <Card title={t("تقييم المحادثة", "Chat review")}>
      {chat.mood ? (
        <>
          <p dir="auto" style={{ marginBlock: "0 var(--space-4)" }}>{chat.summary}</p>
          <Dl
            rows={[
              [t("حال العميل", "Mood"), <Badge key="m" def={MOODS[chat.mood]} />],
              [t("اهتمام بالشراء", "Buying interest"), interestLabel(chat.buying_interest)[lang]],
              [t("وجد إجابته", "Got an answer"), answeredLabel(chat.answered)[lang]],
              ...(chat.typed_messages ? [[t("أسئلته المكتوبة", "Written questions"), answeredLabel(chat.typed_answered ?? null)[lang]] as [string, string]] : []),
              ...(chat.wrong_claim ? [[t("معلومة خاطئة", "Wrong claim"), <span key="w" dir="auto">{chat.wrong_claim}</span>] as [string, ReactNode]] : []),
              [t("ما يمنعه", "What holds them back"), objectionLabel(chat.objection)[lang]],
            ]}
          />
          <p className="ma-help" style={{ marginBlockStart: "var(--space-3)" }}>
            {chat.review_is_old ? t("كتب العميل بعد هذا التقييم، وسيُحدَّث قريبًا. ", "The customer wrote after this review; it will be updated soon. ") : null}
            {t("تقدير آلي قد يخطئ.", "An AI estimate that can be wrong.")}
          </p>
        </>
      ) : (
        <p className="ma-help">{t("لم تُقيَّم بعد. تُقيَّم المحادثة بعد نصف ساعة من آخر رسالة.", "Not reviewed yet. A chat is reviewed half an hour after its last message.")}</p>
      )}
    </Card>
  );
}

function Recordings({ chat }: { chat: AiChat }) {
  const t = useT();
  const lang = useLang();
  const query = useQuery(aiChatsQueries.sessions(chat.agent, chat.conversation_id));
  const visits = query.data;
  return (
    <Card title={t("الجلسة في PostHog", "PostHog session")}>
      {query.isLoading ? <Loading /> : null}
      {query.error || visits?.available === false ? <p className="ma-help">{t("تعذر الوصول إلى PostHog الآن. حاول بعد قليل.", "PostHog can't be reached right now. Try again in a moment.")}</p> : null}
      {visits?.available && !visits.items.length ? <p className="ma-help">{t("لا جلسة مرتبطة بهذه المحادثة. تُربط المحادثات بجلساتها منذ إضافة هذه الميزة فقط.", "No session is linked to this chat. Chats are only linked to sessions since this feature was added.")}</p> : null}
      {visits?.items.length ? (
        <Dl
          rows={visits.items.map((visit) => [
            <span key="at" className="ma-num">{formatDateTime(visit.started_at)}</span>,
            <span key="visit">
              {visit.recording_url ? <a className="ma-link" href={visit.recording_url} target="_blank" rel="noreferrer">{t("افتح التسجيل", "Open recording")}</a> : t("لا تسجيل", "No recording")}
              <span className="ma-help" style={{ display: "block" }}><bdi>{[countryName(visit.country_code, visit.country, lang), visit.os, visit.browser].filter(Boolean).join(" · ")}</bdi></span>
            </span>,
          ])}
        />
      ) : null}
    </Card>
  );
}
