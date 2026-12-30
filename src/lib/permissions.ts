import { useAdminAuth } from "@/lib/auth/store";
import { flatItems, navigation } from "@/config/navigation";
import type { FlatNavItem, NavItem, NavModule } from "@/config/navigation";

/**
 * Presentation-level permission checks for navigation and actions. The API enforces every scope;
 * hiding an item is not authorization. Super admins (`*`) see everything.
 *
 * An area may accept several scopes: the marketing pages, for example, are reachable both with the
 * dedicated marketing scopes and with the legacy catalog/operations scopes that older policies
 * still grant.
 */
const AREA_SCOPE: Record<string, string | string[]> = {
  dashboard: "admin:operations:read",
  orders: "admin:orders:read",
  payments: "admin:orders:read",
  refunds: "admin:orders:read",
  invoices: "admin:orders:read",
  coupons: ["admin:promotions:read", "admin:promotions:write", "admin:catalog:read", "admin:catalog:write"],
  pricing: ["admin:promotions:read", "admin:promotions:write", "admin:catalog:read", "admin:catalog:write"],
  courses: "admin:catalog:read",
  packages: "admin:catalog:read",
  categories: "admin:catalog:read",
  // Course Studio: editing and publishing product pages.
  studio: ["admin:catalog:write", "admin:catalog:update"],
  consultations: "admin:consultations:read",
  // Add/edit availability and reschedule bookings.
  consultationsWrite: ["admin:consultations:write", "admin:consultations:create", "admin:consultations:update"],
  instructors: "admin:catalog:read",
  // Manual expert creation and profile writes; the API enforces `admin:catalog:write`.
  instructorsWrite: ["admin:catalog:write", "admin:catalog:create", "admin:catalog:update"],
  // Expert portal: reviewing expert drafts and sending expert sign-ins.
  experts: ["admin:experts:review", "admin:experts:credentials"],
  // Practice labs: authoring, releases, attempt review and assignments.
  labs: "admin:labs:read",
  labsAnalytics: ["admin:labs:analytics", "admin:labs:read"],
  // Subscription plans (catalog scopes) and subscribers (entitlement scopes).
  subscriptions: "admin:catalog:read",
  subscriptionsWrite: ["admin:catalog:write", "admin:catalog:create", "admin:catalog:update"],
  subscribers: "admin:entitlements:read",
  // Daily limits, use and cost of the student study agent.
  studyLimits: ["admin:learning_paths:read", "admin:learning_paths:manage"],
  subscribersManage: "admin:entitlements:manage",
  certificates: ["admin:certificates:read", "admin:certificates:write", "admin:catalog:read", "admin:operations:read"],
  // Physical-certificate shipping queue.
  fulfillment: ["admin:fulfillment:read", "admin:fulfillment:write"],
  qa: "admin:operations:read",
  customers: "admin:customers:read",
  tickets: ["admin:support:read", "admin:operations:read"],
  affiliates: ["admin:affiliates:read", "admin:operations:read"],
  // Create/approve affiliates, issue their coupons, approve commissions, referral program settings.
  affiliatesWrite: ["admin:affiliates:manage", "admin:operations:manage"],
  marketing: ["admin:marketing:read", "admin:marketing:write", "admin:catalog:read", "admin:catalog:write"],
  reports: ["admin:operations:read", "admin:analytics:read", "admin:marketing:read"],
  settings: "admin:operations:read",
  audit: ["admin:audit:read", "admin:operations:read"],
  // Mastery admin MCP: your AI tokens and the /mcp/admin endpoint.
  ai: "admin:ai:use",
  retention: "admin:retention:read",
  // LMS sync page: the sync workflows, their runs and what they synced.
  lmsSync: ["admin:operations:read", "admin:operations:manage"],
  // Content indexing console (vector index behind smart search and the advisor).
  searchIndex: ["admin:catalog:read", "admin:catalog:write"],
  // Access management (groups, policies, audit traces).
  iam: ["admin:iam:read", "admin:iam:manage"],
  access: ["admin:iam:read", "admin:iam:manage"],
  // Security analytics: events, findings, customer risk, employee activity.
  security: ["admin:security:read", "admin:security:manage"],
  // Observability (event store + Grafana): audit explorer and staff activity…
  observability: ["admin:observability:read", "admin:audit:read", "admin:security:read"],
  // …a customer's activity timeline (support and customer staff need it too)…
  obsCustomer: ["admin:observability:read", "admin:customers:read", "admin:customers:write", "admin:support:read"],
  // …and requests, traces and logs (closer to raw system data).
  obsSystem: ["admin:observability:read", "admin:security:read", "admin:support:read"],
  // Webhooks hub: outbound subscriptions (webhooks) and inbound receivers / event queue (integrations).
  webhooks: ["admin:webhooks:read", "admin:webhooks:manage", "admin:integrations:read", "admin:integrations:manage"],
  // Email studio: e-mail types, versions, layouts and the sent log.
  // WhatsApp templates, automatic messages and log.
  whatsapp: ["admin:whatsapp:read", "admin:whatsapp:write", "admin:whatsapp:publish"],
  emails: ["admin:emails:read", "admin:emails:write", "admin:emails:publish", "admin:emails:send"],
  // Campaigns and reminders to customers: sales and support staff, without the rest of the studio.
  emailCampaigns: ["admin:emails:campaigns", "admin:emails:read", "admin:emails:write", "admin:emails:publish"],
};

// Split write scopes: the umbrella `write` implies create / update / delete (and catalog publish).
// `/admin/me` already lists the fine scopes an umbrella implies; the umbrella stays in each list so
// an older API keeps working.
const CATALOG_EDIT = ["admin:catalog:write", "admin:catalog:create", "admin:catalog:update"];
const CATALOG_CREATE = ["admin:catalog:write", "admin:catalog:create"];
const CATALOG_DELETE = ["admin:catalog:write", "admin:catalog:delete"];
const CATALOG_PUBLISH = ["admin:catalog:write", "admin:catalog:publish"];
/** Every action on live diplomas, and no edit on any other product (the sales team). */
const LIVE_DIPLOMAS = "admin:live_diplomas:manage";
const PROMO_EDIT = ["admin:promotions:write", "admin:promotions:create", "admin:promotions:update", "admin:catalog:write"];
const PROMO_CREATE = ["admin:promotions:write", "admin:promotions:create", "admin:catalog:write", "admin:catalog:create"];
const PROMO_DELETE = ["admin:promotions:write", "admin:promotions:delete", "admin:catalog:write", "admin:catalog:delete"];

/**
 * Write actions, checked before the area fallback so a read-only policy never unlocks them.
 * Each entry lists the scopes the matching API route accepts (see the backend route guards).
 */
const ACTION_SCOPE: Record<string, string[]> = {
  "studyLimits.write": ["admin:learning_paths:manage"],
  "orders.read": ["admin:orders:read", "admin:orders:write"],
  "orders.write": ["admin:orders:write"],
  // Customers who left before paying: whoever sees orders or writes campaigns.
  "abandoned.read": ["admin:orders:read", "admin:emails:campaigns", "admin:emails:read", "admin:emails:write", "admin:emails:publish"],
  // «الأتمتة»: tagging a customer and moving them on the sales pipeline.
  "salesFlow.assign": ["admin:orders:write", "admin:emails:campaigns"],
  // Gift discount tiers: orders staff see them, promotions staff set them.
  "giftTiers.read": ["admin:orders:read", "admin:promotions:read", "admin:promotions:write"],
  "giftTiers.write": ["admin:promotions:write"],
  "payments.read": ["admin:payments:read", "admin:payments:refund"],
  "payments.refund": ["admin:payments:refund"],
  // Installment contracts: `manage` = cancel, settle, check; `plans` = see plans and policy; `configure` = change them.
  "installments.read": ["admin:installments:read", "admin:installments:manage"],
  "installments.manage": ["admin:installments:manage"],
  "installments.plans": ["admin:installments:read", "admin:installments:configure"],
  "installments.configure": ["admin:installments:configure"],
  "refunds.write": ["admin:payments:refund"],
  "refunds.create": ["admin:payments:refund"],
  // Coupons, vouchers and pricing (promotions); `coupons.write` = add or edit.
  "coupons.write": PROMO_EDIT,
  "coupons.create": PROMO_CREATE,
  "coupons.delete": PROMO_DELETE,
  "pricing.write": ["admin:catalog:write", "admin:catalog:update", "admin:promotions:write", "admin:promotions:update"],
  // Catalog: `*.write` = add or edit; delete and publish are separate actions.
  "catalog.write": CATALOG_EDIT,
  "catalog.create": CATALOG_CREATE,
  "catalog.update": ["admin:catalog:write", "admin:catalog:update"],
  "catalog.delete": CATALOG_DELETE,
  "catalog.publish": CATALOG_PUBLISH,
  // Live diplomas: catalog staff, and staff who manage live diplomas only (see `canOnProduct`).
  "liveDiplomas.create": [...CATALOG_CREATE, LIVE_DIPLOMAS],
  "liveDiplomas.update": ["admin:catalog:write", "admin:catalog:update", LIVE_DIPLOMAS],
  "liveDiplomas.publish": [...CATALOG_PUBLISH, LIVE_DIPLOMAS],
  "liveDiplomas.delete": [...CATALOG_DELETE, LIVE_DIPLOMAS],
  "courses.write": CATALOG_EDIT,
  "courses.create": CATALOG_CREATE,
  "courses.delete": CATALOG_DELETE,
  "courses.publish": CATALOG_PUBLISH,
  "packages.create": CATALOG_CREATE,
  "categories.write": CATALOG_EDIT,
  "instructors.write": CATALOG_EDIT,
  "studio.edit": ["admin:catalog:write", "admin:catalog:update"],
  "studio.publish": CATALOG_PUBLISH,
  "certificates.write": ["admin:certificates:write", "admin:catalog:write"],
  "certificates.issue": ["admin:certificates:issue"],
  // The name printed on a customer's LMS certificates; the API takes no catalog scope here.
  "certificates.name": ["admin:certificates:write", "admin:certificates:issue"],
  "fulfillment.write": ["admin:fulfillment:write"],
  "customers.write": ["admin:customers:write", "admin:customers:create", "admin:customers:update"],
  // Bulk access grants (SEC-39): need BOTH of these; check each (`useCan("customers.bulk_grant") && useCan("customers.write_full")`).
  "customers.bulk_grant": ["admin:access:bulk_grant"],
  "customers.write_full": ["admin:customers:write"],
  "customers.create": ["admin:customers:write", "admin:customers:create"],
  // Give or take a student's points for the study agent.
  "customers.points": ["admin:customers:write", "admin:customers:update"],
  // Give a product without payment, and take a given one back ("Grant & revoke access" is enough).
  "customers.grant": ["admin:customers:write", "admin:customers:create", "admin:entitlements:manage"],
  "customers.revoke_grant": ["admin:customers:write", "admin:customers:delete", "admin:entitlements:manage"],
  "customers.delete": ["admin:customers:write", "admin:customers:delete"],
  "consultations.create": ["admin:consultations:write", "admin:consultations:create"],
  "consultations.delete": ["admin:consultations:write", "admin:consultations:delete"],
  "tickets.write": ["admin:support:write", "admin:customers:write", "admin:customers:create", "admin:operations:manage"],
  // Chats with the AI assistants: customer staff, and staff who only see reports.
  "aiChats.read": ["admin:customers:read", "admin:analytics:read"],
  "marketing.write": ["admin:marketing:write", "admin:catalog:write"],
  "operations.manage": ["admin:operations:manage"],
  "settings.write": ["admin:operations:manage"],
  "retention.write": ["admin:retention:manage"],
  "searchIndex.write": ["admin:catalog:write", "admin:catalog:update"],
  "iam.manage": ["admin:iam:manage"],
  "security.manage": ["admin:security:manage"],
  // Webhooks: outbound subscriptions and deliveries; replay/retry needs integrations (or webhooks) manage.
  "webhooks.outbound": ["admin:webhooks:read", "admin:webhooks:manage"],
  "webhooks.manage": ["admin:webhooks:manage"],
  "integrations.manage": ["admin:integrations:manage", "admin:webhooks:manage"],
  // Approve or send back expert drafts (profile, page, blog); approving applies them.
  "experts.review": ["admin:experts:review"],
  // Build credentials batches; only a super admin approves (the API checks `*`).
  "experts.credentials": ["admin:experts:credentials"],
  // Labs: `labs.write` = add or edit; delete is separate.
  "labs.write": ["admin:labs:write", "admin:labs:create", "admin:labs:update"],
  "labs.create": ["admin:labs:write", "admin:labs:create"],
  "labs.delete": ["admin:labs:write", "admin:labs:delete"],
  "labs.export": ["admin:labs:write", "admin:labs:export"],
  "labs.publish": ["admin:labs:publish"],
  "labs.analytics": ["admin:labs:analytics"],
  "labs.assign": ["admin:labs:assign"],
  // AI authoring: MCP access tokens (a per-admin kill switch; tokens never exceed the admin).
  "labs.ai": ["admin:labs:ai"],
  // AI access page (admin MCP tokens).
  "ai.use": ["admin:ai:use"],
  // Operations copilot (agents); the API also requires admin:ai:use.
  "agents.use": ["admin:ai:agents"],
  // Executive room (CEO agent, KPIs, strategy approval): granted per admin in IAM; the API also requires admin:ai:use.
  "executive.use": ["admin:ai:executive"],
  // Email studio: edit drafts and customers' e-mail settings; publish / switch types; test and re-send.
  "emails.write": ["admin:emails:write"],
  "emails.publish": ["admin:emails:publish"],
  "emails.send": ["admin:emails:send"],
  "whatsapp.write": ["admin:whatsapp:write"],
  "whatsapp.publish": ["admin:whatsapp:publish"],
  "whatsapp.send": ["admin:whatsapp:send"],
  "emailCampaigns.write": ["admin:emails:campaigns", "admin:emails:write"],
  "emailCampaigns.send": ["admin:emails:campaigns", "admin:emails:publish"],
  "emailCampaigns.test": ["admin:emails:campaigns", "admin:emails:send"],
};

function scopesSatisfy(scopes: string[], needed: string | string[]): boolean {
  const accepted = Array.isArray(needed) ? needed : [needed];
  return accepted.some((scope) => scopes.includes(scope));
}

export function canWithScopes(scopes: string[] | undefined, permission: string): boolean {
  if (!scopes) return false;
  if (scopes.includes("*")) return true;
  const action = ACTION_SCOPE[permission];
  if (action) return scopesSatisfy(scopes, action);
  const area = permission.split(".")[0];
  const scope = AREA_SCOPE[area];
  return scope ? scopesSatisfy(scopes, scope) : false;
}

/** True when the caller may change IAM state (team lead or super admin). */
export function canManageAccess(scopes: string[] | undefined): boolean {
  if (!scopes) return false;
  return scopes.includes("*") || scopes.includes("admin:iam:manage");
}

/** Reactive check for components: re-renders when the admin's scopes change. */
export function useCan(permission: string): boolean {
  return useAdminAuth((state) => canWithScopes(state.admin?.scopes, permission));
}

/** Non-reactive check for render-time filtering (SCRUM: super admin sees all). */
export function can(permission: string): boolean {
  return canWithScopes(useAdminAuth.getState().admin?.scopes, permission);
}

/** Publish or delete one product: the live diplomas permission counts only when the product is a live diploma. */
export function canOnProduct(productType: string | null | undefined, action: "publish" | "delete"): boolean {
  return can(`${productType === "live_diploma" ? "liveDiplomas" : "catalog"}.${action}`);
}

/** True when an item inside a visible module is allowed. */
export function canSeeNavItem(item: NavItem, scopes?: string[]): boolean {
  if (!scopes) return false;
  return !item.permission || canWithScopes(scopes, item.permission);
}

/**
 * Domain-level access: a module (and its rail entry) is visible only when the admin
 * holds one of its `scopes`. Item permissions still narrow what appears inside, so a
 * marketer gets the Marketing domain and a salesperson gets Sales + Reports.
 */
export function canSeeModule(module: NavModule, scopes?: string[]): boolean {
  if (!scopes) return false;
  if (scopes.includes("*")) return true;
  if (module.scopes?.length) {
    return module.scopes.some((scope) => scopes.includes(scope));
  }
  return module.sections.some((section) =>
    section.items.some((item) => canSeeNavItem(item, scopes)),
  );
}

/**
 * Resolve the navigation entry for a path, preferring a copy that belongs to a domain the
 * admin can actually see. Coupons live under both Sales and Marketing, for example, so a
 * marketer resolves `/sales/coupons` to the Marketing entry (and a salesperson to Sales).
 */
export function resolveActiveItem(path: string, scopes?: string[]): FlatNavItem | null {
  const matches = flatItems(navigation).filter(
    (item) => path === item.href || path.startsWith(`${item.href}/`),
  );
  const allowed = matches.filter(
    (item) => canSeeModule(item.module, scopes) && canSeeNavItem(item, scopes),
  );
  const pool = allowed.length ? allowed : matches;
  return pool.reduce<FlatNavItem | null>(
    (best, item) =>
      !best ||
      item.href.length > best.href.length ||
      (item.href.length === best.href.length && (item.priority ?? 0) > (best.priority ?? 0))
        ? item
        : best,
    null,
  );
}
