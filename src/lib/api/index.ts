/**
 * Admin API layer — one module per back-office category. Every module exports plain service
 * functions, React Query key factories (`<area>Keys`) and `queryOptions` factories (`<area>Queries`).
 * Types are derived from `@/types/openapi` via `operation-types`. Every back-office resource is served by
 * the admin module (`/api/v1/admin/*`) over B2C and the legacy platform; federated items carry `source`
 * (`b2c` | `legacy`) and a `ref`.
 */

export * from "@/lib/api/client";
export * from "@/lib/api/contract";
export * from "@/lib/api/operation-types";

// Auth & access control
export * from "@/lib/api/auth/admin-auth";
export * from "@/lib/api/iam/rbac";
export * from "@/lib/api/iam/access";
export * from "@/lib/api/iam/security";

// Dashboard
export * from "@/lib/api/dashboard/dashboard";

// Sales
export * from "@/lib/api/sales/gifts";
export * from "@/lib/api/sales/installments";
export * from "@/lib/api/sales/live-sales";
export * from "@/lib/api/sales/product-sales";
export * from "@/lib/api/sales/orders";
export * from "@/lib/api/sales/payments";
export * from "@/lib/api/sales/refund-cases";

// Customers
export * from "@/lib/api/customers/customers";
export * from "@/lib/api/customers/customer-admin";
export * from "@/lib/api/customers/scheduled-access";
export * from "@/lib/api/customers/access-import";
export * from "@/lib/api/entitlements/admin";
export * from "@/lib/api/customers/tickets";
export * from "@/lib/api/customers/diagnosis";
export * from "@/lib/api/customers/lms-email";

// Learning
export * from "@/lib/api/learning/catalog";
export * from "@/lib/api/learning/certificates";
export * from "@/lib/api/learning/studio";
export * from "@/lib/api/learning/curriculum";
export * from "@/lib/api/learning/bundles";
export * from "@/lib/api/learning/live-diplomas";
export * from "@/lib/api/learning/pricing";
export * from "@/lib/api/learning/consultations";
export * from "@/lib/api/learning/consultants";
export * from "@/lib/api/learning/expert-profiles";
export * from "@/lib/api/learning/expert-changes";
export * from "@/lib/api/learning/expert-credentials";
export * from "@/lib/api/learning/labs";
export * from "@/lib/api/learning/lab-engines";
export * from "@/lib/api/learning/lab-ai";
export * from "@/lib/api/learning/lab-surfaces";
export * from "@/lib/api/learning/lab-ui-templates";
export * from "@/lib/api/learning/lab-builds";
export * from "@/lib/api/learning/experts";
export * from "@/lib/api/learning/instructors";

// Consultations (B2C)
export * from "@/lib/api/consultations/admin";

// The storefront advisor's questions and knowledge
export * from "@/lib/api/advisor/admin";

// Subscriptions (B2C)
export * from "@/lib/api/subscriptions/admin";
export * from "@/lib/api/subscriptions/study-limits";
export * from "@/lib/api/subscriptions/study-insights";
export * from "@/lib/api/subscriptions/ai-points";

// Marketing
export * from "@/lib/api/marketing/promotions";
export * from "@/lib/api/marketing/coupons";
export * from "@/lib/api/marketing/vouchers";
export * from "@/lib/api/marketing/affiliates";
export * from "@/lib/api/marketing/referrals";
export * from "@/lib/api/marketing/content";
export * from "@/lib/api/marketing/blog";
export * from "@/lib/api/marketing/announcements";
export * from "@/lib/api/marketing/ad-pixels";

// Analytics & reporting
export * from "@/lib/api/analytics/reports";
export * from "@/lib/api/analytics/behavior";
export * from "@/lib/api/analytics/customer-posthog";
export * from "@/lib/api/analytics/ai-chats";
export * from "@/lib/api/analytics/report-library";
export * from "@/lib/api/analytics/resource-reports";

// Search
export * from "@/lib/api/search/search";

// Settings & system
export * from "@/lib/api/settings/settings";
export * from "@/lib/api/settings/integrations";
export * from "@/lib/api/settings/retention";
export * from "@/lib/api/settings/search-index";
export * from "@/lib/api/settings/lms-sync";
export * from "@/lib/api/settings/ai-access";
export * from "@/lib/api/settings/webhooks";
export * from "@/lib/api/emails/abandoned";
export * from "@/lib/api/sales/flow";
export * from "@/lib/api/emails/campaigns";
export * from "@/lib/api/emails/studio";
export * from "@/lib/api/whatsapp";
export * from "@/lib/api/agents/agents";
export * from "@/lib/api/system/health";
export * from "@/lib/api/system/fx";
export * from "@/lib/api/system/preview-tokens";
export * from "@/lib/api/observability";
