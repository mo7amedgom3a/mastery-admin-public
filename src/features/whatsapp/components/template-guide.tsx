import { useT } from "@/lib/i18n";
import { Card } from "@/components/ui/kit";

/** WhatsApp's and respond.io's rules, in the order a writer needs them. */
export function TemplateGuide() {
  const t = useT();
  const topics: [string, string[]][] = [
    [t("أي فئة أختار؟", "Which category?"), [
      t("خدمي: عن شيء اشتراه العميل أو طلبه، مثل قسط أو تذكرة أو موعد. بلا أي عرض.", "Utility: about something the customer bought or asked for, like an instalment, a ticket or a date. No offer in it."),
      t("تسويقي: أي عرض أو خصم أو دعوة للشراء. يصل فقط لمن وافق على العروض.", "Marketing: any offer, discount or invitation to buy. It only reaches people who agreed to offers."),
      t("إن وجدت ميتا عرضًا داخل قالب خدمي حوّلته إلى تسويقي.", "If Meta finds an offer in a utility template, it turns it into a marketing one."),
    ]],
    [t("متى نحتاج قالبًا؟", "When is a template needed?"), [
      t("كل رسالة نبدأ بها نحن تحتاج قالبًا معتمدًا.", "Every message we start needs an approved template."),
      t("بعد رد العميل يمكن للفريق الكتابة بحرية 24 ساعة من respond.io.", "After the customer replies, the team can write freely for 24 hours from respond.io."),
    ]],
    [t("ما الذي ترفضه ميتا؟", "What does Meta reject?"), [
      t("نص يبدأ أو ينتهي بمتغير، أو متغيران متجاوران.", "Text that starts or ends with a variable, or two variables side by side."),
      t("متغير بلا مثال، أو نص قصير بمتغيرات كثيرة.", "A variable without a sample, or a short text with many variables."),
      t("روابط مختصرة أو wa.me، وطلب بيانات البطاقة أو الهوية.", "Short links or wa.me, and asking for card or ID details."),
      t("قوالب تجريبية أو مكررة.", "Test templates or copies of existing ones."),
    ]],
    [t("نصائح للكتابة", "Writing tips"), [
      t("اذكر الموضوع في أول سطر: القسط، التذكرة، الموعد.", "Name the subject in the first line: the instalment, the ticket, the date."),
      t("رسالة واحدة لفكرة واحدة، وزر واحد يفتح الصفحة المناسبة.", "One idea per message, and one button that opens the right page."),
      t("للنص العريض ضع الكلمة بين نجمتين: *مهم*.", "For bold, put the word between asterisks: *important*."),
    ]],
    [t("بعد الاعتماد", "After approval"), [
      t("تعديل القالب المعتمد يعيده إلى المراجعة، والحد 10 تعديلات كل 30 يومًا.", "Editing an approved template sends it back to review, at most 10 edits in 30 days."),
      t("اسم القالب المحذوف لا يُستخدم مجددًا قبل 30 يومًا.", "A deleted template's name can't be used again for 30 days."),
    ]],
  ];
  return (
    <Card title={t("دليل الكتابة", "Writing guide")}>
      <div className="ma-wa-guide">
        {topics.map(([title, lines], index) => (
          <details key={title} open={index === 0}>
            <summary>{title}</summary>
            <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
          </details>
        ))}
      </div>
    </Card>
  );
}
