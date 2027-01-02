export type Label = { ar: string; en: string };

export type NavItem = {
  title: Label;
  href: string;
  permission?: string;
  badge?: string;
  /**
   * Tie-break when the same destination appears under more than one module: the higher
   * priority owns the rail highlight. Used by Tickets, reachable from both Customers and
   * the top-level Support module.
   */
  priority?: number;
  children?: NavItem[];
};
export type NavSection = { title: Label; items: NavItem[] };
export type NavModule = {
  id: string;
  title: Label;
  icon: string;
  href?: string;
  disabled?: boolean;
  note?: Label;
  /**
   * Domain-level scopes: the module (and its rail entry) is visible when the admin
   * holds at least one of them. Item permissions still narrow what shows inside.
   * This is what keeps a marketer out of Sales and a salesperson out of Marketing.
   */
  scopes?: string[];
  sections: NavSection[];
};

/**
 * Single source for the primary rail and the secondary sidebar. Port of the demo's
 * `config/navigation.js`; only stable destinations live here — details, studio and wizards are
 * contextual routes.
 */
export const navigation: NavModule[] = [
  {
    id: "dashboard",
    title: { ar: "الرئيسية", en: "Home" },
    icon: "home",
    scopes: ["admin:operations:read"],
    sections: [
      {
        title: { ar: "نظرة عامة", en: "Overview" },
        items: [
          { title: { ar: "لوحة المؤشرات", en: "Dashboard" }, href: "/dashboard", permission: "dashboard.read" },
          { title: { ar: "صندوق المهام", en: "Ops inbox" }, href: "/dashboard/inbox", permission: "dashboard.read", badge: "inbox" },
          { title: { ar: "البحث", en: "Search" }, href: "/search", permission: "dashboard.read" },
        ],
      },
    ],
  },
  {
    id: "executive",
    title: { ar: "الغرفة التنفيذية", en: "Executive room" },
    icon: "star",
    scopes: ["admin:ai:executive"],
    sections: [
      {
        title: { ar: "الإدارة التنفيذية", en: "Executive" },
        items: [
          { title: { ar: "الغرفة التنفيذية", en: "Executive room" }, href: "/executive", permission: "executive.use" },
        ],
      },
    ],
  },
  {
    id: "sales",
    title: { ar: "المبيعات", en: "Sales" },
    icon: "cart",
    scopes: ["admin:orders:read", "admin:orders:write", "admin:payments:read", "admin:payments:refund", "admin:installments:read", "admin:installments:manage", "admin:operations:read", "admin:operations:manage", "admin:emails:campaigns"],
    sections: [
      {
        title: { ar: "التجارة", en: "Commerce" },
        items: [
          { title: { ar: "نظرة عامة", en: "Overview" }, href: "/sales/overview", permission: "orders.read" },
          { title: { ar: "الملخص", en: "Customer summary" }, href: "/sales/summary", permission: "orders.read" },
          { title: { ar: "الطلبات", en: "Orders" }, href: "/sales/orders", permission: "orders.read" },
          { title: { ar: "مبيعات المنتجات", en: "Product sales" }, href: "/sales/products", permission: "orders.read" },
          { title: { ar: "الدبلومات المباشرة", en: "Live diplomas" }, href: "/sales/live-diplomas", permission: "orders.read" },
          { title: { ar: "السلات المتروكة", en: "Abandoned carts" }, href: "/sales/abandoned", permission: "abandoned.read" },
          { title: { ar: "الأتمتة", en: "Automation" }, href: "/sales/automation", permission: "abandoned.read" },
          { title: { ar: "الهدايا", en: "Gifts" }, href: "/sales/gifts", permission: "orders.read" },
          { title: { ar: "المدفوعات", en: "Payments" }, href: "/sales/payments", permission: "payments.read" },
          { title: { ar: "التقسيط المباشر", en: "Installments" }, href: "/sales/installments", permission: "installments.read" },
          { title: { ar: "الاستردادات", en: "Refunds" }, href: "/sales/refunds", permission: "refunds.read", badge: "refunds" },
          { title: { ar: "الفواتير", en: "Invoices" }, href: "/sales/invoices", permission: "invoices.read" },
          { title: { ar: "الحملات والتذكيرات", en: "Campaigns & reminders" }, href: "/emails/campaigns", permission: "emailCampaigns.read" },
        ],
      },
      {
        title: { ar: "التسعير", en: "Pricing" },
        items: [
          { title: { ar: "الكوبونات", en: "Coupons" }, href: "/sales/coupons", permission: "coupons.read" },
          { title: { ar: "قسائم الرصيد", en: "Vouchers" }, href: "/sales/vouchers", permission: "coupons.read" },
          { title: { ar: "التسعير", en: "Pricing" }, href: "/sales/pricing", permission: "pricing.read" },
          { title: { ar: "قوائم الأسعار (قديم)", en: "Price lists (legacy)" }, href: "/sales/price-lists", permission: "pricing.read" },
          { title: { ar: "العروض", en: "Offers" }, href: "/sales/offers", permission: "pricing.read" },
        ],
      },
    ],
  },
  {
    id: "learning",
    title: { ar: "التعلم", en: "Learning" },
    icon: "book",
    scopes: ["admin:catalog:write", "admin:live_diplomas:manage", "admin:labs:read", "admin:labs:write", "admin:labs:publish", "admin:labs:analytics", "admin:labs:assign", "admin:labs:ai"],
    sections: [
      {
        title: { ar: "البرامج والمقررات", en: "Courses & Programs" },
        items: [
          {
            title: { ar: "الدورات", en: "Courses" },
            href: "/learning/courses",
            permission: "courses.read",
            children: [
              { title: { ar: "قائمة الدورات", en: "All courses" }, href: "/learning/courses", permission: "courses.read" },
              { title: { ar: "إضافة دورة", en: "Add course" }, href: "/learning/courses/new", permission: "catalog.write" },
            ],
          },
          {
            title: { ar: "الدبلومات", en: "Diplomas" },
            href: "/learning/diplomas",
            permission: "courses.read",
            children: [
              { title: { ar: "قائمة الدبلومات", en: "All diplomas" }, href: "/learning/diplomas", permission: "courses.read" },
            ],
          },
          {
            title: { ar: "الدبلومات المباشرة", en: "Live diplomas" },
            href: "/learning/live",
            permission: "courses.read",
            children: [
              { title: { ar: "قائمة الدبلومات المباشرة", en: "All live diplomas" }, href: "/learning/live", permission: "courses.read" },
              { title: { ar: "إضافة دبلوم مباشر", en: "Add live diploma" }, href: "/learning/live-diplomas/new", permission: "liveDiplomas.create" },
            ],
          },
          {
            title: { ar: "الباقات", en: "Bundles" },
            href: "/learning/bundles",
            permission: "packages.read",
            children: [
              { title: { ar: "قائمة الباقات", en: "All bundles" }, href: "/learning/bundles", permission: "packages.read" },
              { title: { ar: "إضافة باقة", en: "Add bundle" }, href: "/learning/bundles/new", permission: "catalog.write" },
            ],
          },
          {
            title: { ar: "الحزم", en: "Packages" },
            href: "/learning/packages",
            permission: "packages.read",
            children: [
              { title: { ar: "قائمة الحزم", en: "All packages" }, href: "/learning/packages", permission: "packages.read" },
              { title: { ar: "إضافة حزمة", en: "Add package" }, href: "/learning/packages/new", permission: "catalog.write" },
            ],
          },
        ],
      },
      {
        title: { ar: "الكتالوج", en: "Catalog" },
        items: [
          { title: { ar: "الكتالوج العام", en: "All catalog" }, href: "/learning/catalog", permission: "courses.read" },
          { title: { ar: "التصنيفات", en: "Categories" }, href: "/learning/categories", permission: "categories.read" },
        ],
      },
      {
        title: { ar: "المختبرات العملية", en: "Practice labs" },
        items: [
          {
            title: { ar: "المختبرات", en: "Labs" },
            href: "/learning/labs",
            permission: "labs.read",
            children: [
              { title: { ar: "قائمة المختبرات", en: "All labs" }, href: "/learning/labs", permission: "labs.read" },
              { title: { ar: "مختبر جديد", en: "New lab" }, href: "/learning/labs/new", permission: "labs.write" },
              { title: { ar: "المحرّكات", en: "Engines" }, href: "/learning/labs/engines", permission: "labs.read" },
              { title: { ar: "الشخصيات", en: "Personas" }, href: "/learning/labs/personas", permission: "labs.read" },
              { title: { ar: "قوالب الواجهات", en: "UI templates" }, href: "/learning/labs/templates", permission: "labs.read" },
              { title: { ar: "آليات التشغيل والبلوكات", en: "Runtimes & artifacts" }, href: "/learning/labs/runtimes", permission: "labs.read" },
              { title: { ar: "البناء في الخلفية", en: "Lab builds" }, href: "/learning/labs/builds", permission: "agents.use" },
              { title: { ar: "طلبات المراجعة", en: "Review requests" }, href: "/learning/labs/changes", permission: "labs.read" },
              { title: { ar: "وصول الذكاء الاصطناعي", en: "AI access" }, href: "/learning/labs/ai", permission: "labs.ai" },
            ],
          },
        ],
      },
      {
        title: { ar: "التقديم", en: "Delivery" },
        items: [
          { title: { ar: "الشهادات", en: "Certificates" }, href: "/learning/certificates", permission: "certificates.read" },
          { title: { ar: "أسئلة المتدربين", en: "Q&A inbox" }, href: "/learning/qa", permission: "qa.read", badge: "qa" },
        ],
      },
    ],
  },
  {
    id: "trainers",
    title: { ar: "المدربون", en: "Trainers" },
    icon: "user",
    scopes: ["admin:catalog:write", "admin:experts:review", "admin:experts:credentials"],
    sections: [
      {
        title: { ar: "إدارة المدربين", en: "Trainers management" },
        items: [
          {
            title: { ar: "المدربون", en: "Instructors" },
            href: "/learning/instructors",
            permission: "instructors.read",
            children: [
              { title: { ar: "قائمة المدربين", en: "All instructors" }, href: "/learning/instructors", permission: "instructors.read" },
              { title: { ar: "إضافة مدرب", en: "Add instructor" }, href: "/learning/instructors/new", permission: "instructors.write" },
            ],
          },
          { title: { ar: "طلبات المدربين", en: "Trainer requests" }, href: "/learning/applications", permission: "instructors.read", badge: "applications" },
          { title: { ar: "مسودات الخبراء", en: "Expert drafts" }, href: "/learning/expert-changes", permission: "experts.review" },
          { title: { ar: "دخول الخبراء", en: "Expert sign-ins" }, href: "/learning/expert-credentials", permission: "experts.credentials" },
        ],
      },
    ],
  },
  {
    id: "consultations",
    title: { ar: "الاستشارات", en: "Consultations" },
    icon: "calendar",
    scopes: ["admin:consultations:read", "admin:consultations:write"],
    sections: [
      {
        title: { ar: "الجلسات والمواعيد", en: "Sessions & bookings" },
        items: [
          { title: { ar: "نظرة عامة", en: "Overview" }, href: "/consultations", permission: "consultations.read" },
          { title: { ar: "مباشر الآن", en: "Live now" }, href: "/consultations/live", permission: "consultations.read" },
          { title: { ar: "الحجوزات", en: "Bookings" }, href: "/consultations/bookings", permission: "consultations.read" },
          { title: { ar: "الطلبات", en: "Orders" }, href: "/consultations/orders", permission: "consultations.read" },
        ],
      },
      {
        title: { ar: "الخدمات والخبراء", en: "Services & experts" },
        items: [
          {
            title: { ar: "خدمات الاستشارات", en: "Consultation services" },
            href: "/learning/consultations",
            permission: "consultations.read",
            children: [
              { title: { ar: "جميع الاستشارات", en: "All consultations" }, href: "/learning/consultations", permission: "consultations.read" },
              { title: { ar: "إضافة استشارة", en: "Add consultation" }, href: "/learning/consultations/new", permission: "consultations.read" },
            ],
          },
          { title: { ar: "الخبراء", en: "Experts" }, href: "/consultations/experts", permission: "consultations.read" },
          { title: { ar: "المستشارون", en: "Consultants" }, href: "/learning/consultants", permission: "consultations.read" },
        ],
      },
    ],
  },
  {
    id: "subscriptions",
    title: { ar: "الاشتراكات", en: "Subscriptions" },
    icon: "refresh",
    scopes: ["admin:catalog:write", "admin:entitlements:read", "admin:entitlements:manage", "admin:learning_paths:read"],
    sections: [
      {
        title: { ar: "الاشتراكات", en: "Subscriptions" },
        items: [
          { title: { ar: "نظرة عامة", en: "Overview" }, href: "/subscriptions", permission: "subscriptions.read" },
          { title: { ar: "الباقات", en: "Plans" }, href: "/subscriptions/plans", permission: "subscriptions.read" },
          { title: { ar: "المزايا", en: "Features" }, href: "/subscriptions/features", permission: "subscriptions.read" },
          { title: { ar: "المشتركون", en: "Subscribers" }, href: "/subscriptions/subscribers", permission: "subscribers.read" },
          { title: { ar: "طلبات الشركات", en: "Company leads" }, href: "/subscriptions/team-leads", permission: "subscribers.read" },
          { title: { ar: "مؤشرات الشركات", en: "Company insights" }, href: "/subscriptions/company-insights", permission: "subscriptions.read" },
          { title: { ar: "الأسئلة الشائعة", en: "FAQ" }, href: "/subscriptions/faqs", permission: "subscriptions.read" },
          { title: { ar: "مسؤول تهيئة الشركات", en: "Onboarding contact" }, href: "/subscriptions/onboarding-contact", permission: "subscriptions.read" },
          { title: { ar: "استخدام ماستري الذكي", en: "Study agent usage" }, href: "/subscriptions/study-usage", permission: "studyLimits.read" },
          { title: { ar: "حدود ماستري الذكي", en: "Study agent limits" }, href: "/subscriptions/study-limits", permission: "studyLimits.read" },
        ],
      },
    ],
  },
  {
    id: "customers",
    title: { ar: "العملاء", en: "Customers" },
    icon: "users",
    scopes: ["admin:customers:read", "admin:customers:write", "admin:operations:read"],
    sections: [
      {
        title: { ar: "الأشخاص", en: "People" },
        items: [
          { title: { ar: "العملاء", en: "Customers" }, href: "/customers", permission: "customers.read" },
          { title: { ar: "الاستعلام عن مشترك", en: "Account lookup" }, href: "/customers/accounts", permission: "customers.read" },
          { title: { ar: "تأكيد البريد في المنصة", en: "LMS e-mail confirmation" }, href: "/customers/lms-email", permission: "customers.read" },
          { title: { ar: "وصول العملاء", en: "Customer access" }, href: "/customers/entitlements", permission: "subscribers.read" },
          { title: { ar: "الشرائح", en: "Segments" }, href: "/customers/segments", permission: "customers.read" },
        ],
      },
    ],
  },
  {
    // Main-rail entry for customer support (its only entry: listing it under Customers too
    // confused staff, BUG-050). The URL stays /customers/tickets; `priority` makes this the
    // module the rail highlights for it.
    id: "support",
    title: { ar: "الدعم", en: "Support" },
    icon: "ticket",
    scopes: ["admin:support:read", "admin:customers:read", "admin:operations:read", "admin:emails:campaigns"],
    sections: [
      {
        title: { ar: "الدعم الفني", en: "Customer support" },
        items: [
          {
            title: { ar: "التذاكر", en: "Tickets" },
            href: "/customers/tickets",
            permission: "tickets.read",
            badge: "tickets",
            priority: 1,
          },
          { title: { ar: "الحملات والتذكيرات", en: "Campaigns & reminders" }, href: "/emails/campaigns", permission: "emailCampaigns.read" },
        ],
      },
    ],
  },
  {
    id: "marketing",
    title: { ar: "التسويق", en: "Marketing" },
    icon: "megaphone",
    scopes: ["admin:marketing:read", "admin:marketing:write", "admin:promotions:read", "admin:promotions:write", "admin:affiliates:read", "admin:affiliates:manage"],
    sections: [
      {
        title: { ar: "الاستقطاب", en: "Acquisition" },
        items: [
          { title: { ar: "المسوقون بالعمولة", en: "Affiliates" }, href: "/marketing/affiliates", permission: "affiliates.read" },
          { title: { ar: "العمولات", en: "Commissions" }, href: "/marketing/commissions", permission: "affiliates.read" },
          { title: { ar: "ادعُ صديقًا", en: "Invite a friend" }, href: "/marketing/referral-program", permission: "affiliates.read" },
          { title: { ar: "طلبات الصرف (النظام القديم)", en: "Legacy payout requests" }, href: "/marketing/payouts", permission: "affiliates.read", badge: "payouts" },
          { title: { ar: "سياسة البرنامج", en: "Program policy" }, href: "/marketing/policies", permission: "affiliates.read" },
          { title: { ar: "أشرطة الإعلانات", en: "Announcement bars" }, href: "/marketing/announcements", permission: "marketing.read" },
          { title: { ar: "بكسلات الإعلانات", en: "Ad pixels" }, href: "/marketing/ad-pixels", permission: "marketing.read" },
        ],
      },
      {
        title: { ar: "الترويج", en: "Promotions" },
        items: [
          { title: { ar: "الكوبونات", en: "Coupons" }, href: "/sales/coupons", permission: "coupons.read" },
          { title: { ar: "قسائم الرصيد", en: "Vouchers" }, href: "/sales/vouchers", permission: "coupons.read" },
          { title: { ar: "العروض", en: "Offers" }, href: "/sales/offers", permission: "pricing.read" },
        ],
      },
      {
        title: { ar: "الموقع", en: "Website" },
        items: [
          { title: { ar: "البانرات والسلايدر", en: "Banners & sliders" }, href: "/marketing/banners", permission: "marketing.read" },
          {
            title: { ar: "المدونة", en: "Blog" },
            href: "/marketing/blog",
            permission: "marketing.read",
            children: [
              { title: { ar: "المقالات", en: "Posts" }, href: "/marketing/blog", permission: "marketing.read" },
              { title: { ar: "مشتركو المدونة", en: "Blog subscribers" }, href: "/marketing/blog/subscribers", permission: "marketing.read" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "emails",
    title: { ar: "الرسائل", en: "E-mails" },
    icon: "mail",
    scopes: ["admin:emails:read", "admin:emails:write", "admin:emails:publish", "admin:emails:send", "admin:emails:campaigns", "admin:whatsapp:read", "admin:whatsapp:write", "admin:whatsapp:publish"],
    sections: [
      {
        title: { ar: "استوديو الرسائل", en: "Email studio" },
        items: [
          { title: { ar: "أنواع الرسائل", en: "E-mail types" }, href: "/emails", permission: "emails.read" },
          { title: { ar: "الحملات والتذكيرات", en: "Campaigns & reminders" }, href: "/emails/campaigns", permission: "emailCampaigns.read", priority: 1 },
          { title: { ar: "قواعد الإرسال", en: "Sending rules" }, href: "/emails/rules", permission: "emails.read" },
          { title: { ar: "التصاميم", en: "Layouts" }, href: "/emails/layouts", permission: "emails.read" },
          { title: { ar: "سجل الإرسال", en: "Sent log" }, href: "/emails/log", permission: "emails.read" },
        ],
      },
      {
        title: { ar: "واتساب", en: "WhatsApp" },
        items: [
          { title: { ar: "نظرة عامة", en: "Overview" }, href: "/whatsapp", permission: "whatsapp.read" },
          { title: { ar: "الرسائل التلقائية", en: "Automatic messages" }, href: "/whatsapp/automations", permission: "whatsapp.read" },
          { title: { ar: "القوالب", en: "Templates" }, href: "/whatsapp/templates", permission: "whatsapp.read" },
          { title: { ar: "السجل", en: "Log" }, href: "/whatsapp/log", permission: "whatsapp.read" },
        ],
      },
    ],
  },
  {
    id: "analytics",
    title: { ar: "التقارير", en: "Analytics" },
    icon: "chart",
    scopes: ["admin:analytics:read", "admin:orders:read", "admin:operations:read", "admin:customers:read"],
    sections: [
      {
        title: { ar: "التقارير", en: "Reports" },
        items: [
          { title: { ar: "المبيعات", en: "Sales" }, href: "/analytics/sales", permission: "reports.sales" },
          { title: { ar: "المنتجات", en: "Products" }, href: "/analytics/products", permission: "reports.products" },
          { title: { ar: "الكوبونات", en: "Coupons" }, href: "/analytics/coupons", permission: "reports.coupons" },
          { title: { ar: "العملاء", en: "Customers" }, href: "/analytics/customers", permission: "reports.customers" },
          { title: { ar: "المسوقون", en: "Affiliates" }, href: "/analytics/affiliates", permission: "reports.affiliates" },
          { title: { ar: "التقييمات", en: "Ratings" }, href: "/analytics/ratings", permission: "reports.ratings" },
          { title: { ar: "الشهادات", en: "Certificates" }, href: "/analytics/certificates", permission: "reports.certificates" },
          { title: { ar: "الموارد", en: "Resources" }, href: "/analytics/resources", permission: "reports.products" },
          { title: { ar: "مكتبة التقارير", en: "Reports library" }, href: "/analytics/library", permission: "reports" },
        ],
      },
      {
        title: { ar: "السلوك", en: "Behavior" },
        items: [
          { title: { ar: "سلوك المستخدمين", en: "User behavior" }, href: "/analytics/behavior", permission: "reports.sales" },
          { title: { ar: "المسار التحويلي", en: "Conversion funnel" }, href: "/analytics/funnels", permission: "reports.sales" },
          { title: { ar: "تحليلات PostHog", en: "PostHog analytics" }, href: "/analytics/posthog", permission: "reports.sales" },
          { title: { ar: "مخطط السلوك", en: "Behavior map" }, href: "/analytics/behavior-map", permission: "reports.sales" },
          { title: { ar: "محادثات الذكاء الاصطناعي", en: "AI chats" }, href: "/analytics/ai", permission: "aiChats.read" },
          { title: { ar: "أسئلة المستشار الشائعة", en: "Advisor questions" }, href: "/analytics/advisor-faqs", permission: "subscriptions.read" },
          { title: { ar: "معرفة الدبلومات", en: "Diploma knowledge" }, href: "/analytics/advisor-knowledge", permission: "subscriptions.read" },
        ],
      },
    ],
  },
  {
    id: "access",
    title: { ar: "إدارة الوصول", en: "Access" },
    icon: "shield",
    scopes: ["admin:iam:read", "admin:iam:manage", "admin:security:read", "admin:security:manage"],
    sections: [
      {
        title: { ar: "الفرق والسياسات", en: "Teams & policies" },
        items: [
          { title: { ar: "المستخدمون", en: "Users" }, href: "/access/users", permission: "iam.users" },
          { title: { ar: "الفرق", en: "Teams" }, href: "/access/teams", permission: "iam.teams" },
          { title: { ar: "السياسات والقوالب", en: "Policies & templates" }, href: "/access/policies", permission: "iam.policies" },
          { title: { ar: "الإجراءات والصلاحيات", en: "Actions & permissions" }, href: "/access/actions", permission: "iam.policies" },
          { title: { ar: "سياسات السجلات", en: "Record policies" }, href: "/access/resources", permission: "iam.policies" },
          { title: { ar: "محاكي السياسات", en: "Policy simulator" }, href: "/access/simulator", permission: "iam.policies" },
          { title: { ar: "سجل التدقيق والتتبع", en: "Audit & tracing" }, href: "/access/audit", permission: "iam.audit" },
        ],
      },
      {
        title: { ar: "الأمن", en: "Security" },
        items: [
          { title: { ar: "الأمن والتدقيق", en: "Security & audit" }, href: "/access/security", permission: "security.read" },
        ],
      },
    ],
  },
  {
    id: "observability",
    title: { ar: "المراقبة", en: "Observability" },
    icon: "activity",
    scopes: ["admin:observability:read", "admin:audit:read", "admin:security:read", "admin:support:read"],
    sections: [
      {
        title: { ar: "التدقيق والتتبع", en: "Audit & tracing" },
        items: [
          { title: { ar: "نظرة عامة وبحث بالطلب", en: "Overview & request lookup" }, href: "/observability/overview", permission: "obsSystem.read" },
          { title: { ar: "مستكشف التدقيق", en: "Audit explorer" }, href: "/observability/audit", permission: "observability.read" },
          { title: { ar: "نشاط الموظفين", en: "Staff activity" }, href: "/observability/staff", permission: "observability.read" },
        ],
      },
    ],
  },
  {
    id: "settings",
    title: { ar: "الإعدادات", en: "Settings" },
    icon: "settings",
    scopes: ["admin:operations:read", "admin:operations:manage", "admin:retention:read", "admin:retention:manage", "admin:catalog:read", "admin:catalog:write", "admin:ai:use", "admin:webhooks:read", "admin:webhooks:manage", "admin:integrations:read", "admin:integrations:manage"],
    sections: [
      {
        title: { ar: "مساحة العمل", en: "Workspace" },
        items: [
          { title: { ar: "عام", en: "General" }, href: "/settings/general", permission: "settings.read" },
          { title: { ar: "المستخدمون والفرق", en: "Users & teams" }, href: "/access/users", permission: "iam.users" },
          // Settings -> Integrations is hidden: env vars are the source of truth
          // for secrets and configuration (backend routes answer 404).
          { title: { ar: "الإشعارات", en: "Notifications" }, href: "/settings/notifications", permission: "settings.read" },
          { title: { ar: "سجل التدقيق", en: "Audit log" }, href: "/observability/audit", permission: "observability.read" },
          { title: { ar: "الاحتفاظ بالبيانات", en: "Data retention" }, href: "/settings/retention", permission: "retention.read" },
          { title: { ar: "فهرسة المحتوى", en: "Content indexing" }, href: "/settings/search-index", permission: "searchIndex.read" },
          { title: { ar: "مزامنة LMS", en: "LMS sync" }, href: "/settings/lms-sync", permission: "lmsSync.read" },
          { title: { ar: "الويبهوك", en: "Webhooks" }, href: "/settings/webhooks", permission: "webhooks.read" },
          { title: { ar: "وصول الذكاء الاصطناعي", en: "AI access" }, href: "/settings/ai", permission: "ai.use" },
          { title: { ar: "موافقات المساعد", en: "Assistant approvals" }, href: "/ai/agents/actions", permission: "agents.use" },
          { title: { ar: "سجل عمل المساعد", en: "Assistant history" }, href: "/ai/agents/runs", permission: "agents.use" },
          { title: { ar: "ما يتذكّره المساعد عنك", en: "Assistant memory" }, href: "/ai/agents/memory", permission: "agents.use" },
        ],
      },
    ],
  },
  {
    id: "companies",
    title: { ar: "الشركات", en: "Companies" },
    icon: "building",
    scopes: ["admin:catalog:read", "admin:catalog:write", "admin:entitlements:read"],
    sections: [{
      title: { ar: "الطلبات والاشتراكات", en: "Requests & subscriptions" },
      items: [
        { title: { ar: "طلبات التدريب", en: "Training requests" }, href: "/companies", permission: "instructors.read" },
        { title: { ar: "طلبات اشتراكات الشركات", en: "Subscription requests" }, href: "/companies/leads", permission: "subscribers.read" },
        { title: { ar: "مؤشرات الشركات", en: "Company insights" }, href: "/companies/insights", permission: "subscriptions.read" },
        { title: { ar: "مسؤول تهيئة الشركات", en: "Onboarding contact" }, href: "/companies/onboarding-contact", permission: "subscriptions.read" },
      ],
    }],
  },
];

export type FlatNavItem = NavItem & { module: NavModule; section: NavSection; parent?: NavItem };

/** Flat list of visible destinations for search and active matching. */
export function flatItems(nav: NavModule[] = navigation): FlatNavItem[] {
  return nav.flatMap((module) =>
    module.sections.flatMap((section) =>
      section.items.flatMap((item) => {
        const out: FlatNavItem[] = [{ ...item, module, section }];
        if (item.children) {
          for (const child of item.children) {
            out.push({ ...child, module, section, parent: item });
          }
        }
        return out;
      }),
    ),
  );
}

/**
 * Most specific sidebar item for a path, matching on whole segments:
 * "/sales/orders/1042/refund" → "/sales/orders"; "/sales/orders-archive" does not match it.
 */
export function matchActive(path: string, items: FlatNavItem[] = flatItems()): FlatNavItem | null {
  let best: FlatNavItem | null = null;
  for (const item of items) {
    if (path === item.href || path.startsWith(`${item.href}/`)) {
      if (
        !best ||
        item.href.length > best.href.length ||
        (item.href.length === best.href.length && (item.priority ?? 0) > (best.priority ?? 0))
      ) {
        best = item;
      }
    }
  }
  return best;
}
