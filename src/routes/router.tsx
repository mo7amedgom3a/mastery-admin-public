import { Navigate, createBrowserRouter } from "react-router-dom";

import { Shell } from "@/components/layout/shell";
import { LandingRedirect, RequireAdmin, RequireScope } from "@/routes/guard";
import AccessPage from "@/features/iam/pages/access-page";
import ResourcePoliciesPage from "@/features/iam/pages/resource-policies-page";
import ActionsPage from "@/features/iam/pages/actions-page";
import SecurityPage from "@/features/iam/pages/security-page";
import MySecurityPage from "@/features/iam/pages/my-security-page";
import UserDetailPage from "@/features/iam/pages/user-detail-page";
import TeamDetailPage from "@/features/iam/pages/team-detail-page";
import DashboardPage from "@/features/dashboard/pages/dashboard-page";
import ExecutivePage from "@/features/executive/pages/executive-page";
import InboxPage from "@/features/dashboard/pages/inbox-page";
import SalesOverviewPage from "@/features/sales/pages/sales-overview-page";
import LiveCohortSalesPage from "@/features/sales/live/live-cohort-page";
import LiveDiplomaSalesPage from "@/features/sales/live/live-diplomas-page";
import ProductSalesListPage from "@/features/sales/products/products-page";
import ProductSalesPage from "@/features/sales/products/product-page";
import SalesSummaryPage from "@/features/sales/pages/sales-summary-page";
import AbandonedPage from "@/features/sales/abandoned/abandoned-page";
import SalesAutomationPage from "@/features/sales/automation/automation-page";
import OrdersPage from "@/features/sales/pages/orders-page";
import OrderDetailPage from "@/features/sales/pages/order-detail-page";
import PaymentsPage from "@/features/sales/pages/payments-page";
import PaymentDetailPage from "@/features/sales/pages/payment-detail-page";
import RefundsPage from "@/features/sales/pages/refunds-page";
import RefundCaseDetailPage from "@/features/sales/pages/refund-case-detail-page";
import GiftsPage from "@/features/sales/pages/gifts-page";
import InstallmentsPage from "@/features/sales/pages/installments-page";
import InstallmentDetailPage from "@/features/sales/pages/installment-detail-page";
import InvoicesPage from "@/features/sales/pages/invoices-page";
import CouponsPage from "@/features/marketing/pages/coupons-page";
import CouponNewPage from "@/features/marketing/pages/coupon-new-page";
import CouponDetailPage from "@/features/marketing/pages/coupon-detail-page";
import { AdPixelsPage } from "@/features/marketing/pages/ad-pixels-page";
import { AnnouncementBarEditorPage } from "@/features/marketing/announcements/pages/announcement-bar-editor-page";
import { AnnouncementBarsPage } from "@/features/marketing/announcements/pages/announcement-bars-page";
import VouchersPage from "@/features/marketing/pages/vouchers-page";
import VoucherIssuePage from "@/features/marketing/pages/voucher-issue-page";
import VoucherDetailPage from "@/features/marketing/pages/voucher-detail-page";
import CustomersPage from "@/features/customers/pages/customers-page";
import CustomerDetailPage from "@/features/customers/pages/customer-detail-page";
import AccountsPage from "@/features/customers/pages/accounts-page";
import LmsEmailPage from "@/features/customers/pages/lms-email-page";
import EntitlementsPage from "@/features/entitlements/pages/entitlements-page";
import PricingPage from "@/features/pricing/pages/pricing-page";
import TicketsPage from "@/features/customers/pages/tickets-page";
import TicketDetailPage from "@/features/customers/pages/ticket-detail-page";
import AuditPage from "@/features/settings/pages/audit-page";
import ObservabilityPage from "@/features/observability/pages/observability-page";
import AuditExplorerPage from "@/features/observability/pages/audit-explorer-page";
import StaffActivityPage from "@/features/observability/pages/staff-activity-page";
import RequestPage, { TracePage } from "@/features/observability/pages/request-page";
import RetentionPage from "@/features/settings/pages/retention-page";
import SearchIndexPage from "@/features/settings/pages/search-index-page";
import LmsSyncPage from "@/features/settings/pages/lms-sync-page";
import GeneralSettingsPage from "@/features/settings/pages/general-settings-page";
import AdminAiAccessPage from "@/features/settings/pages/ai-access-page";
import WebhooksPage from "@/features/settings/pages/webhooks-page";
import { EmailTypesPage } from "@/features/emails/pages/email-types-page";
import { EmailTypePage } from "@/features/emails/pages/email-type-page";
import { EmailTemplateStudioPage } from "@/features/emails/pages/email-template-studio-page";
import { EmailLayoutsPage } from "@/features/emails/pages/email-layouts-page";
import { EmailLayoutStudioPage } from "@/features/emails/pages/email-layout-studio-page";
import { EmailLogPage } from "@/features/emails/pages/email-log-page";
import { EmailRulesPage } from "@/features/emails/pages/email-rules-page";
import { EmailCampaignPage } from "@/features/emails/pages/email-campaign-page";
import { EmailCampaignsPage } from "@/features/emails/pages/email-campaigns-page";
import { EmailRulePage } from "@/features/emails/pages/email-rule-page";
import { WhatsappOverviewPage } from "@/features/whatsapp/pages/whatsapp-overview-page";
import { WhatsappAutomationsPage } from "@/features/whatsapp/pages/whatsapp-automations-page";
import { WhatsappTemplatesPage } from "@/features/whatsapp/pages/whatsapp-templates-page";
import { WhatsappStudioPage } from "@/features/whatsapp/pages/whatsapp-studio-page";
import { WhatsappLogPage } from "@/features/whatsapp/pages/whatsapp-log-page";
import AgentActionsPage from "@/features/agents/pages/agent-actions-page";
import AgentMemoryPage from "@/features/agents/pages/agent-memory-page";
import AgentRunsPage from "@/features/agents/pages/agent-runs-page";
import PartnersPage from "@/features/marketing/pages/partners-page";
import PartnerNewPage from "@/features/marketing/pages/partner-new-page";
import PartnerDetailPage from "@/features/marketing/pages/partner-detail-page";
import AffiliateCommissionsPage from "@/features/marketing/pages/affiliate-commissions-page";
import AffiliateImportPage from "@/features/marketing/pages/affiliate-import-page";
import ReferralProgramPage from "@/features/marketing/pages/referral-program-page";
import AffiliatesAnalyticsPage from "@/features/marketing/pages/affiliates-analytics-page";
import PayoutsPage from "@/features/marketing/pages/payouts-page";
import CatalogPage from "@/features/learning/pages/catalog-page";
import CourseNewPage from "@/features/learning/pages/course-new-page";
import PackageNewPage from "@/features/learning/pages/package-new-page";
import ConsultationNewPage from "@/features/learning/pages/consultation-new-page";
import BundleNewPage from "@/features/learning/pages/bundle-new-page";
import LiveDiplomaNewPage from "@/features/learning/pages/live-diploma-new-page";
import ProductDetailPage from "@/features/learning/pages/product-detail-page";
import CohortStudioPage from "@/features/learning/product-detail/cohort-studio-page";
import CourseStudioPage from "@/features/learning/studio/pages/course-studio-page";
import ConsultationsPage from "@/features/learning/pages/consultations-page";
import ConsultationsOverviewPage from "@/features/consultations/pages/overview-page";
import LiveMeetingsPage from "@/features/consultations/pages/live-page";
import ConsultationExpertsPage from "@/features/consultations/pages/experts-page";
import ExpertDetailPage from "@/features/consultations/pages/expert-detail-page";
import ConsultationBookingsPage from "@/features/consultations/pages/bookings-page";
import BookingDetailPage from "@/features/consultations/pages/booking-detail-page";
import ConsultationOrdersPage from "@/features/consultations/pages/orders-page";
import SubscriptionsOverviewPage from "@/features/subscriptions/pages/overview-page";
import SubscriptionPlansPage from "@/features/subscriptions/pages/plans-page";
import SubscriptionPlanNewPage from "@/features/subscriptions/pages/plan-new-page";
import SubscriptionPlanDetailPage from "@/features/subscriptions/pages/plan-detail-page";
import SubscribersPage from "@/features/subscriptions/pages/subscribers-page";
import SubscriptionFeaturesPage from "@/features/subscriptions/pages/features-page";
import SubscriberDetailPage from "@/features/subscriptions/pages/subscriber-detail-page";
import TeamLeadsPage from "@/features/subscriptions/pages/team-leads-page";
import TeamLeadDetailPage from "@/features/subscriptions/pages/team-lead-detail-page";
import StudyLimitsPage from "@/features/subscriptions/pages/study-limits-page";
import StudyBillingPage from "@/features/subscriptions/pages/study-billing-page";
import StudyUsagePage from "@/features/subscriptions/pages/study-usage-page";
import StudyFilesPage from "@/features/subscriptions/pages/study-files-page";
import OnboardingContactPage from "@/features/subscriptions/pages/onboarding-contact-page";
import SubscriptionFaqsPage from "@/features/subscriptions/pages/faqs-page";
import CompanyInsightsPage from "@/features/subscriptions/pages/company-insights-page";
import ConsultationDetailPage from "@/features/learning/pages/consultation-detail-page";
import ConsultantsPage from "@/features/learning/pages/consultants-page";
import ConsultantDetailPage from "@/features/learning/pages/consultant-detail-page";
import InstructorsPage from "@/features/learning/pages/instructors-page";
import ExpertChangesPage from "@/features/learning/expert-portal/pages/expert-changes-page";
import ExpertChangePage from "@/features/learning/expert-portal/pages/expert-change-page";
import ExpertCredentialsPage from "@/features/learning/expert-portal/pages/expert-credentials-page";
import ExpertCredentialBatchPage from "@/features/learning/expert-portal/pages/expert-credential-batch-page";
import InstructorNewPage from "@/features/learning/pages/instructor-new-page";
import ExpertStudioPage from "@/features/learning/expert-profile/expert-studio-page";
import InstructorDetailPage from "@/features/learning/pages/instructor-detail-page";
import LabsPage from "@/features/learning/labs/pages/labs-page";
import LabNewPage from "@/features/learning/labs/pages/lab-new-page";
import LabsCatalogPage from "@/features/learning/labs/pages/labs-catalog-page";
import EnginesPage from "@/features/learning/labs/pages/engines-page";
import EngineNewPage from "@/features/learning/labs/pages/engine-new-page";
import EngineStudioPage from "@/features/learning/labs/pages/engine-studio-page";
import PersonasPage from "@/features/learning/labs/pages/personas-page";
import PersonaEditorPage from "@/features/learning/labs/pages/persona-editor-page";
import UiTemplatesPage from "@/features/learning/labs/pages/ui-templates-page";
import UiTemplateStudioPage from "@/features/learning/labs/pages/ui-template-studio-page";
import LabDetailPage from "@/features/learning/labs/pages/lab-detail-page";
import LabStudioPage from "@/features/learning/labs/pages/lab-studio-page";
import LabAttemptsPage from "@/features/learning/labs/pages/lab-attempts-page";
import LabAttemptPage from "@/features/learning/labs/pages/lab-attempt-page";
import LabAnalyticsPage from "@/features/learning/labs/pages/lab-analytics-page";
import LabAssignmentsPage from "@/features/learning/labs/pages/lab-assignments-page";
import ChangeRequestsPage from "@/features/learning/labs/pages/change-requests-page";
import ChangeRequestPage from "@/features/learning/labs/pages/change-request-page";
import LabBuildsPage from "@/features/learning/labs/builds/lab-builds-page";
import LabBuildPage from "@/features/learning/labs/builds/lab-build-page";
import AiAccessPage from "@/features/learning/labs/pages/ai-access-page";
import OAuthConsentPage from "@/features/settings/pages/oauth-consent-page";
import AnalyticsSalesPage, {
  CouponsReportPage,
  CustomersReportPage,
  ProductsReportPage,
} from "@/features/analytics/pages/reports-page";
import BannersPage from "@/features/marketing/pages/banners-page";
import BlogPostsPage from "@/features/marketing/blog/pages/blog-posts-page";
import BlogStudioPage from "@/features/marketing/blog/pages/blog-studio-page";
import BlogSubscribersPage from "@/features/marketing/blog/pages/blog-subscribers-page";
import PoliciesPage from "@/features/marketing/pages/policies-page";
import BehaviorOverviewPage from "@/features/analytics/pages/behavior-page";
import FunnelsPage from "@/features/analytics/pages/funnels-page";
import PostHogAnalyticsPage from "@/features/analytics/pages/posthog-page";
import BehaviorMapPage from "@/features/analytics/pages/behavior-map-page";
import AiChatsPage from "@/features/ai-insights/pages/ai-chats-page";
import AdvisorFaqsPage from "@/features/advisor/pages/advisor-faqs-page";
import AdvisorKnowledgePage from "@/features/advisor/pages/advisor-knowledge-page";
import AiChatPage from "@/features/ai-insights/pages/ai-chat-page";
import ReportLibraryPage from "@/features/analytics/pages/report-library-page";
import ResourcesReportPage from "@/features/analytics/pages/resources-report-page";
import SearchPage from "@/features/dashboard/pages/search-page";
import { CertificatesPage as IssuedCertificatesPage } from "@/features/certificates/pages/certificates-page";
import {
  AffiliatesReportPage,
  CategoriesPage,
  CertificatesPage,
  CommissionsPage,
  InstructorApplicationsPage,
  CompanyRequestsPage,
  NotificationsPage,
  OffersPage,
  PriceListsPage,
  RatingsPage,
  SegmentsPage,
} from "@/pages/panels";
import LegacyCatalogRedirect from "@/pages/legacy-catalog-redirect";
import PlaceholderPage from "@/pages/placeholder";
import LoginPage from "@/pages/login";
import SetPasswordPage from "@/pages/set-password";
import ForgotPasswordPage from "@/pages/forgot-password";
import NotFoundPage, { RouteErrorPage } from "@/pages/not-found";

const ph = (ar: string, en: string) => <PlaceholderPage titleAr={ar} titleEn={en} />;

export const ROUTER = createBrowserRouter([
  { path: "/login", element: <LoginPage />, errorElement: <RouteErrorPage /> },
  { path: "/set-password", element: <SetPasswordPage />, errorElement: <RouteErrorPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage />, errorElement: <RouteErrorPage /> },
  // AI apps (claude.ai, ChatGPT…) asking to connect over OAuth; signed in, but outside the shell.
  { path: "/oauth/consent", element: <RequireAdmin><OAuthConsentPage /></RequireAdmin>, errorElement: <RouteErrorPage /> },
  {
    path: "/",
    element: (
      <RequireAdmin>
        <Shell />
      </RequireAdmin>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <LandingRedirect /> },
      // The shell blocks read access through the nav match; write-only pages (`/new`, imports,
      // studios) sit under read-only nav entries, so they carry their own write guard.

      // Home
      { path: "dashboard", element: <RequireScope permission="dashboard.read"><DashboardPage /></RequireScope> },
      { path: "executive", element: <RequireScope permission="executive.use"><ExecutivePage /></RequireScope> },
      { path: "dashboard/inbox", element: <RequireScope permission="dashboard.read"><InboxPage /></RequireScope> },
      { path: "search", element: <RequireScope permission="dashboard.read"><SearchPage /></RequireScope> },

      // Sales
      { path: "sales/overview", element: <SalesOverviewPage /> },
      { path: "sales/summary", element: <SalesSummaryPage /> },
      { path: "sales/orders", element: <OrdersPage /> },
      { path: "sales/products", element: <ProductSalesListPage /> },
      { path: "sales/products/:productId", element: <ProductSalesPage /> },
      { path: "sales/live-diplomas", element: <LiveDiplomaSalesPage /> },
      { path: "sales/live-diplomas/:cohortId", element: <LiveCohortSalesPage /> },
      { path: "sales/abandoned", element: <AbandonedPage /> },
      { path: "sales/automation", element: <SalesAutomationPage /> },
      { path: "sales/orders/:id", element: <OrderDetailPage /> },
      { path: "sales/gifts", element: <GiftsPage /> },
      { path: "sales/installments", element: <InstallmentsPage /> },
      { path: "sales/installments/:id", element: <InstallmentDetailPage /> },
      { path: "sales/payments", element: <PaymentsPage /> },
      { path: "sales/payments/:id", element: <PaymentDetailPage /> },
      { path: "sales/refunds", element: <RefundsPage /> },
      { path: "sales/refunds/:id", element: <RefundCaseDetailPage /> },
      { path: "sales/invoices", element: <InvoicesPage /> },
      { path: "sales/coupons", element: <CouponsPage /> },
      { path: "sales/coupons/new", element: <RequireScope permission="coupons.write"><CouponNewPage /></RequireScope> },
      { path: "sales/coupons/:promotionId", element: <CouponDetailPage /> },
      { path: "sales/vouchers", element: <VouchersPage /> },
      { path: "sales/vouchers/new", element: <RequireScope permission="coupons.write"><VoucherIssuePage /></RequireScope> },
      { path: "sales/vouchers/:voucherId", element: <VoucherDetailPage /> },
      { path: "sales/pricing", element: <PricingPage /> },
      { path: "sales/price-lists", element: <PriceListsPage /> },
      { path: "sales/offers", element: <OffersPage /> },

      // Learning
      // Practice labs: list, overview, authoring Studio, attempts, analytics and assignments.
      { path: "learning/labs", element: <LabsPage /> },
      { path: "learning/labs/new", element: <RequireScope permission="labs.write"><LabNewPage /></RequireScope> },
      // Engines are admin templates on code runtimes; personas are a reusable library.
      { path: "learning/labs/engines", element: <EnginesPage /> },
      { path: "learning/labs/engines/new", element: <RequireScope permission="labs.write"><EngineNewPage /></RequireScope> },
      { path: "learning/labs/engines/:engineId", element: <EngineStudioPage /> },
      { path: "learning/labs/engines/:engineId/edit", element: <EngineStudioPage /> },
      { path: "learning/labs/personas", element: <PersonasPage /> },
      { path: "learning/labs/personas/new", element: <RequireScope permission="labs.write"><PersonaEditorPage /></RequireScope> },
      { path: "learning/labs/personas/:personaId", element: <PersonaEditorPage /> },
      // UI templates: custom lab UI written once, approved once, used in many labs.
      { path: "learning/labs/templates", element: <UiTemplatesPage /> },
      { path: "learning/labs/templates/:templateId", element: <UiTemplateStudioPage /> },
      { path: "learning/labs/runtimes", element: <LabsCatalogPage /> },
      // Publish review requests (AI-authored drafts) and AI access tokens for MCP clients.
      { path: "learning/labs/changes", element: <ChangeRequestsPage /> },
      { path: "learning/labs/changes/:changeRequestId", element: <ChangeRequestPage /> },
      // Background builds by the labs agent (durable workflow): follow, answer, cancel.
      { path: "learning/labs/builds", element: <RequireScope permission="agents.use"><LabBuildsPage /></RequireScope> },
      { path: "learning/labs/builds/:buildId", element: <RequireScope permission="agents.use"><LabBuildPage /></RequireScope> },
      { path: "learning/labs/ai", element: <RequireScope permission="labs.ai"><AiAccessPage /></RequireScope> },
      { path: "learning/labs/:labId", element: <LabDetailPage /> },
      { path: "learning/labs/:labId/edit", element: <LabStudioPage />, handle: { studio: true } },
      { path: "learning/labs/:labId/attempts", element: <LabAttemptsPage /> },
      { path: "learning/labs/:labId/attempts/:attemptId", element: <LabAttemptPage /> },
      { path: "learning/labs/:labId/analytics", element: <LabAnalyticsPage /> },
      { path: "learning/labs/:labId/assignments", element: <LabAssignmentsPage /> },
      { path: "learning/courses", element: <CatalogPage defaultType="course" /> },
      { path: "learning/courses/new", element: <RequireScope permission="catalog.write"><CourseNewPage /></RequireScope> },
      { path: "learning/diplomas", element: <CatalogPage defaultType="diploma" /> },
      { path: "learning/live", element: <CatalogPage defaultType="live_diploma" /> },
      { path: "learning/live-diplomas", element: <Navigate to="/learning/live" replace /> },
      { path: "learning/live-diplomas/new", element: <RequireScope permission="liveDiplomas.create"><LiveDiplomaNewPage /></RequireScope> },
      { path: "learning/bundles", element: <CatalogPage defaultType="package" /> },
      { path: "learning/bundles/new", element: <RequireScope permission="catalog.write"><PackageNewPage /></RequireScope> },
      { path: "learning/packages", element: <CatalogPage defaultType="bundle" /> },
      { path: "learning/packages/new", element: <RequireScope permission="catalog.write"><BundleNewPage /></RequireScope> },
      { path: "learning/catalog", element: <CatalogPage /> },
      { path: "learning/catalog/:productId", element: <ProductDetailPage /> },
      // Full-width workspace: the shell hides its sidebar for routes with `handle.studio`.
      { path: "learning/catalog/:productId/cohorts/:cohortId/studio", element: <RequireScope permission="liveDiplomas.update"><CohortStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "learning/catalog/:productId/studio", element: <RequireScope permission="studio.edit"><CourseStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "learning/backoffice", element: <Navigate to="/learning/catalog" replace /> },
      { path: "learning/backoffice/:kind/:legacyId", element: <LegacyCatalogRedirect /> },
      { path: "learning/categories", element: <CategoriesPage /> },
      { path: "learning/consultations", element: <ConsultationsPage /> },
      { path: "learning/consultations/new", element: <RequireScope permission="catalog.write"><ConsultationNewPage /></RequireScope> },
      { path: "learning/consultations/:id", element: <ConsultationDetailPage /> },
      { path: "learning/consultants", element: <ConsultantsPage /> },
      { path: "learning/consultants/:id", element: <ConsultantDetailPage /> },
      { path: "learning/instructors", element: <InstructorsPage /> },
      { path: "learning/expert-credentials", element: <RequireScope permission="experts.credentials"><ExpertCredentialsPage /></RequireScope> },
      { path: "learning/expert-credentials/:batchId", element: <RequireScope permission="experts.credentials"><ExpertCredentialBatchPage /></RequireScope> },
      { path: "learning/expert-changes", element: <RequireScope permission="experts.review"><ExpertChangesPage /></RequireScope> },
      { path: "learning/expert-changes/:changeRequestId", element: <RequireScope permission="experts.review"><ExpertChangePage /></RequireScope> },
      // Literal `new` before the catch-all (`/:trainerId` would otherwise swallow it).
      { path: "learning/instructors/new", element: <RequireScope permission="instructors.write"><InstructorNewPage /></RequireScope> },
      { path: "learning/instructors/:trainerId", element: <InstructorDetailPage /> },
      { path: "learning/instructors/:trainerId/studio", element: <RequireScope permission="instructors.write"><ExpertStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "learning/instructors/:trainerId/:tab", element: <InstructorDetailPage /> },
      { path: "learning/applications", element: <InstructorApplicationsPage /> },
      { path: "learning/applications/:id", element: <InstructorApplicationsPage /> },
      { path: "trainers", element: <Navigate to="/learning/instructors" replace /> },
      { path: "trainers/applications", element: <Navigate to="/learning/applications" replace /> },
      { path: "instructors", element: <Navigate to="/learning/instructors" replace /> },
      { path: "instructors/applications", element: <Navigate to="/learning/applications" replace /> },
      { path: "learning/company-requests", element: <Navigate to="/companies" replace /> },
      { path: "companies", element: <CompanyRequestsPage /> },
      { path: "companies/:id", element: <CompanyRequestsPage /> },
      { path: "learning/certificates", element: <IssuedCertificatesPage /> },
      { path: "learning/qa", element: ph("أسئلة المتدربين", "Q&A inbox") },

      // Consultations (B2C)
      { path: "consultations", element: <ConsultationsOverviewPage /> },
      { path: "consultations/live", element: <LiveMeetingsPage /> },
      { path: "consultations/services", element: <Navigate to="/learning/consultations" replace /> },
      { path: "consultations/consultants", element: <Navigate to="/learning/consultants" replace /> },
      { path: "consultations/experts", element: <ConsultationExpertsPage /> },
      { path: "consultations/experts/:id", element: <ExpertDetailPage /> },
      { path: "consultations/bookings", element: <ConsultationBookingsPage /> },
      { path: "consultations/bookings/:id", element: <BookingDetailPage /> },
      { path: "consultations/orders", element: <ConsultationOrdersPage /> },

      // Subscriptions (B2C)
      { path: "subscriptions", element: <SubscriptionsOverviewPage /> },
      { path: "subscriptions/plans", element: <SubscriptionPlansPage /> },
      { path: "subscriptions/plans/new", element: <RequireScope permission="subscriptionsWrite.write"><SubscriptionPlanNewPage /></RequireScope> },
      { path: "subscriptions/plans/:id", element: <SubscriptionPlanDetailPage /> },
      { path: "subscriptions/features", element: <SubscriptionFeaturesPage /> },
      { path: "subscriptions/subscribers", element: <SubscribersPage /> },
      { path: "subscriptions/subscribers/:id", element: <SubscriberDetailPage /> },
      { path: "subscriptions/team-leads", element: <TeamLeadsPage /> },
      { path: "subscriptions/team-leads/:id", element: <TeamLeadDetailPage /> },
      { path: "subscriptions/company-insights", element: <CompanyInsightsPage /> },
      { path: "subscriptions/onboarding-contact", element: <OnboardingContactPage /> },
      { path: "subscriptions/faqs", element: <SubscriptionFaqsPage /> },
      { path: "subscriptions/study-limits", element: <StudyLimitsPage /> },
      { path: "subscriptions/study-usage", element: <StudyUsagePage /> },
      { path: "subscriptions/study-usage/billing", element: <StudyBillingPage /> },
      { path: "subscriptions/study-usage/files", element: <StudyFilesPage /> },
      { path: "companies/leads", element: <TeamLeadsPage /> },
      { path: "companies/leads/:id", element: <TeamLeadDetailPage /> },
      { path: "companies/insights", element: <CompanyInsightsPage /> },
      { path: "companies/onboarding-contact", element: <OnboardingContactPage /> },

      // Customers
      { path: "customers", element: <CustomersPage /> },
      { path: "customers/:id", element: <CustomerDetailPage /> },
      { path: "customers/accounts", element: <AccountsPage /> },
      { path: "customers/lms-email", element: <LmsEmailPage /> },
      { path: "customers/entitlements", element: <EntitlementsPage /> },
      { path: "customers/segments", element: <SegmentsPage /> },
      { path: "customers/tickets", element: <TicketsPage /> },
      { path: "customers/tickets/:ticketId", element: <TicketDetailPage /> },
      { path: "admin/support/b2c", element: <Navigate to="/customers/tickets" replace /> },
      { path: "admin/support/b2c/:ticketId", element: <Navigate to="/customers/tickets/:ticketId" replace /> },

      // Marketing
      { path: "marketing/affiliates", element: <PartnersPage /> },
      { path: "marketing/affiliates/new", element: <RequireScope permission="affiliatesWrite.manage"><PartnerNewPage /></RequireScope> },
      { path: "marketing/affiliates/import", element: <RequireScope permission="affiliatesWrite.manage"><AffiliateImportPage /></RequireScope> },
      { path: "marketing/affiliates/:partnerId", element: <PartnerDetailPage /> },
      { path: "marketing/commissions", element: <AffiliateCommissionsPage /> },
      { path: "marketing/commissions/legacy", element: <CommissionsPage /> },
      { path: "marketing/referral-program", element: <ReferralProgramPage /> },
      { path: "marketing/payouts", element: <PayoutsPage /> },
      { path: "marketing/ad-pixels", element: <RequireScope permission="marketing.read"><AdPixelsPage /></RequireScope> },
      { path: "marketing/announcements", element: <RequireScope permission="marketing.read"><AnnouncementBarsPage /></RequireScope> },
      { path: "marketing/announcements/:barId", element: <RequireScope permission="marketing.read"><AnnouncementBarEditorPage /></RequireScope> },
      { path: "marketing/policies", element: <PoliciesPage /> },
      { path: "marketing/banners", element: <BannersPage /> },
      { path: "marketing/blog", element: <RequireScope permission="marketing.read"><BlogPostsPage /></RequireScope> },
      { path: "marketing/blog/subscribers", element: <RequireScope permission="marketing.read"><BlogSubscribersPage /></RequireScope> },
      { path: "marketing/blog/:postId/studio", element: <RequireScope permission="marketing.write"><BlogStudioPage /></RequireScope>, handle: { studio: true } },

      // Analytics
      { path: "analytics/sales", element: <AnalyticsSalesPage /> },
      { path: "analytics/products", element: <ProductsReportPage /> },
      { path: "analytics/coupons", element: <CouponsReportPage /> },
      { path: "analytics/customers", element: <CustomersReportPage /> },
      { path: "analytics/affiliates", element: <AffiliatesAnalyticsPage /> },
      { path: "analytics/affiliates/legacy", element: <AffiliatesReportPage /> },
      { path: "analytics/ratings", element: <RatingsPage /> },
      { path: "analytics/certificates", element: <CertificatesPage /> },
      { path: "analytics/resources", element: <ResourcesReportPage /> },
      { path: "analytics/library", element: <ReportLibraryPage /> },
      { path: "analytics/behavior", element: <BehaviorOverviewPage /> },
      { path: "analytics/funnels", element: <FunnelsPage /> },
      { path: "analytics/posthog", element: <PostHogAnalyticsPage /> },
      { path: "analytics/behavior-map", element: <BehaviorMapPage /> },
      { path: "analytics/ai", element: <RequireScope permission="aiChats.read"><AiChatsPage /></RequireScope> },
      { path: "analytics/ai/:agent/:id", element: <RequireScope permission="aiChats.read"><AiChatPage /></RequireScope> },

      { path: "analytics/advisor-faqs", element: <RequireScope permission="subscriptions.read"><AdvisorFaqsPage /></RequireScope> },
      { path: "analytics/advisor-knowledge", element: <RequireScope permission="subscriptions.read"><AdvisorKnowledgePage /></RequireScope> },

      // Access management (IAM)
      { path: "access", element: <Navigate to="/access/users" replace /> },
      { path: "access/users", element: <RequireScope permission="iam.read"><AccessPage /></RequireScope> },
      { path: "access/users/:adminUserId", element: <RequireScope permission="iam.read"><UserDetailPage /></RequireScope> },
      { path: "access/teams", element: <RequireScope permission="iam.read"><AccessPage /></RequireScope> },
      { path: "access/teams/:groupId", element: <RequireScope permission="iam.read"><TeamDetailPage /></RequireScope> },
      { path: "access/policies", element: <RequireScope permission="iam.read"><AccessPage /></RequireScope> },
      { path: "access/audit", element: <RequireScope permission="iam.read"><AccessPage /></RequireScope> },
      { path: "access/simulator", element: <RequireScope permission="iam.read"><AccessPage /></RequireScope> },
      { path: "access/resources", element: <RequireScope permission="iam.read"><ResourcePoliciesPage /></RequireScope> },
      { path: "access/actions", element: <RequireScope permission="iam.read"><ActionsPage /></RequireScope> },
      { path: "account/security", element: <MySecurityPage /> },
      { path: "access/security", element: <RequireScope permission="security.read"><SecurityPage /></RequireScope> },

      // Observability (event store + Grafana)
      { path: "observability", element: <Navigate to="/observability/overview" replace /> },
      { path: "observability/overview", element: <RequireScope permission="obsSystem.read"><ObservabilityPage /></RequireScope> },
      { path: "observability/audit", element: <RequireScope permission="observability.read"><AuditExplorerPage /></RequireScope> },
      { path: "observability/staff", element: <RequireScope permission="observability.read"><StaffActivityPage /></RequireScope> },
      { path: "observability/requests", element: <Navigate to="/observability/overview" replace /> },
      { path: "observability/requests/:requestId", element: <RequireScope permission="obsSystem.read"><RequestPage /></RequireScope> },
      { path: "observability/traces/:traceId", element: <RequireScope permission="obsSystem.read"><TracePage /></RequireScope> },

      // Settings
      { path: "settings/general", element: <GeneralSettingsPage /> },
      { path: "settings/team", element: <Navigate to="/access/users" replace /> },
      // The runtime-settings dashboard is hidden: environment variables are the single
      // source of truth for secrets and configuration. Visiting the old URL lands on
      // Settings -> General instead of a dead page.
      { path: "settings/integrations", element: <Navigate to="/settings/general" replace /> },
      { path: "settings/notifications", element: <NotificationsPage /> },
      // The audit log moved to Observability (full history); the SQL page (last 15 days) stays as a fallback.
      { path: "settings/audit", element: <Navigate to="/observability/audit" replace /> },
      { path: "settings/audit/legacy", element: <AuditPage /> },
      { path: "settings/retention", element: <RequireScope permission="retention.read"><RetentionPage /></RequireScope> },
      { path: "settings/search-index", element: <RequireScope permission="searchIndex.read"><SearchIndexPage /></RequireScope> },
      { path: "settings/lms-sync", element: <RequireScope permission="lmsSync.read"><LmsSyncPage /></RequireScope> },
      { path: "settings/webhooks", element: <RequireScope permission="webhooks.read"><WebhooksPage /></RequireScope> },
      // Email studio: types, version studio, layouts, sent log.
      { path: "emails", element: <RequireScope permission="emails.read"><EmailTypesPage /></RequireScope> },
      { path: "emails/types/:typeKey", element: <RequireScope permission="emails.read"><EmailTypePage /></RequireScope> },
      { path: "emails/templates/:templateId/studio", element: <RequireScope permission="emails.read"><EmailTemplateStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "emails/layouts", element: <RequireScope permission="emails.read"><EmailLayoutsPage /></RequireScope> },
      { path: "emails/layouts/:layoutKey/studio", element: <RequireScope permission="emails.read"><EmailLayoutStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "emails/log", element: <RequireScope permission="emails.read"><EmailLogPage /></RequireScope> },
      { path: "emails/campaigns", element: <RequireScope permission="emailCampaigns.read"><EmailCampaignsPage /></RequireScope> },
      { path: "emails/campaigns/:campaignId", element: <RequireScope permission="emailCampaigns.read"><EmailCampaignPage /></RequireScope> },
      { path: "emails/rules", element: <RequireScope permission="emails.read"><EmailRulesPage /></RequireScope> },
      { path: "emails/rules/:ruleId", element: <RequireScope permission="emails.read"><EmailRulePage /></RequireScope> },
      { path: "whatsapp", element: <RequireScope permission="whatsapp.read"><WhatsappOverviewPage /></RequireScope> },
      { path: "whatsapp/automations", element: <RequireScope permission="whatsapp.read"><WhatsappAutomationsPage /></RequireScope> },
      { path: "whatsapp/templates", element: <RequireScope permission="whatsapp.read"><WhatsappTemplatesPage /></RequireScope> },
      { path: "whatsapp/templates/:templateId/studio", element: <RequireScope permission="whatsapp.read"><WhatsappStudioPage /></RequireScope>, handle: { studio: true } },
      { path: "whatsapp/log", element: <RequireScope permission="whatsapp.read"><WhatsappLogPage /></RequireScope> },
      { path: "settings/ai", element: <RequireScope permission="ai.use"><AdminAiAccessPage /></RequireScope> },
      { path: "settings/copilot", element: <Navigate to="/ai/agents/actions" replace /> },
      { path: "ai/agents/actions", element: <RequireScope permission="agents.use"><AgentActionsPage /></RequireScope> },
      { path: "ai/agents/runs", element: <RequireScope permission="agents.use"><AgentRunsPage /></RequireScope> },
      { path: "ai/agents/memory", element: <RequireScope permission="agents.use"><AgentMemoryPage /></RequireScope> },

      // Unknown paths stay in the shell and say so, instead of silently bouncing to the dashboard.
      { path: "*", element: <NotFoundPage /> },
    ],
  },
]);
