/** The storefront's PostHog event names in words; a new event shows its own name until it is added here. */
const NAMES: Record<string, [string, string]> = {
  $pageview: ["فتح صفحة", "Opened a page"],
  $autocapture: ["نقرة", "Click"],
  $pageleave: ["غادر الصفحة", "Left the page"],
  $rageclick: ["نقر متكرر بغضب", "Rage click"],
  $exception: ["خطأ في الصفحة", "Page error"],
  $identify: ["تعرّف الموقع عليه", "Recognised"],
  course_viewed: ["شاهد دورة", "Viewed a course"],
  diploma_viewed: ["شاهد دبلومة", "Viewed a diploma"],
  package_viewed: ["شاهد حقيبة", "Viewed a package"],
  consultation_viewed: ["شاهد استشارة", "Viewed a consultation"],
  course_searched: ["بحث", "Searched"],
  product_clicked: ["نقر على منتج", "Clicked a product"],
  cart_added: ["أضاف إلى السلة", "Added to cart"],
  checkout_started: ["بدأ الدفع", "Started checkout"],
  payment_completed: ["أتم الدفع", "Paid"],
  payment_failed: ["فشل الدفع", "Payment failed"],
  payment_cancelled: ["ألغى الدفع", "Cancelled the payment"],
  login_started: ["بدأ تسجيل الدخول", "Started signing in"],
  signed_in: ["سجّل الدخول", "Signed in"],
  signed_up: ["أنشأ حسابًا", "Signed up"],
  ai_advisor_opened: ["فتح المستشار الذكي", "Opened the AI advisor"],
  ai_opened: ["فتح مساعدًا ذكيًا", "Opened an AI assistant"],
  ai_message_sent: ["أرسل رسالة للذكاء", "Sent an AI message"],
  ai_reply_received: ["وصله رد الذكاء", "Got an AI reply"],
  ai_item_created: ["أنشأ عنصرًا بالذكاء", "Made something with AI"],
  ai_points_used_up: ["نفدت نقاط الذكاء", "Ran out of AI points"],
  ai_recommendation_clicked: ["نقر على ترشيح الذكاء", "Clicked an AI recommendation"],
};

export function eventName(name: string, lang: "ar" | "en"): string {
  return NAMES[name]?.[lang === "ar" ? 0 : 1] ?? name;
}

/** The country in the page's language; PostHog only gives the English name. */
export function countryName(code: string | null | undefined, name: string | null | undefined, lang: "ar" | "en"): string {
  if (lang === "ar" && code && /^[A-Z]{2}$/.test(code)) return new Intl.DisplayNames("ar", { type: "region" }).of(code) ?? name ?? code;
  return name ?? code ?? "—";
}
