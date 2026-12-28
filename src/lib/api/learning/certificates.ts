import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPatch, apiPost, apiPut, apiRaw } from "@/lib/api/client";
import type { QueryParams, RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/*
 * B2C certificates (`/admin/catalog/products/{ref}/certificate-*`, `/admin/certificates`). Settings are per
 * course / diploma / live diploma; the preview endpoints render an unsaved draft with the same template the
 * issued PDF is printed from. Legacy certificate templates stay in `catalog.ts` (`certificateTemplates`).
 */

type GetSettingsOp = "get_certificate_settings_api_v1_admin_catalog_products__product_ref__certificate_settings_get";
type PutSettingsOp = "put_certificate_settings_api_v1_admin_catalog_products__product_ref__certificate_settings_put";
type PreviewOp = "preview_certificate_html_api_v1_admin_catalog_products__product_ref__certificate_preview_post";
type RecipientsOp =
  "list_certificate_recipients_api_v1_admin_catalog_products__product_ref__certificate_recipients_get";
type IssueOp = "issue_certificates_api_v1_admin_certificates_issue_post";
type ListOp = "list_certificates_api_v1_admin_certificates_get";
type GetOp = "get_certificate_api_v1_admin_certificates__certificate_id__get";
type RevokeOp = "revoke_certificate_api_v1_admin_certificates__certificate_id__revoke_post";
type ReissueOp = "reissue_certificate_api_v1_admin_certificates__certificate_id__reissue_post";
type RenameOp = "set_certificate_recipient_name_api_v1_admin_certificates__certificate_id__recipient_name_patch";
type QuizzesOp =
  "list_certificate_quizzes_api_v1_admin_catalog_products__product_ref__certificate_quizzes_get";
type AttemptsOp = "customer_quiz_attempts_api_v1_admin_customers__customer_ref__quiz_attempts_get";
type AttemptOp = "customer_quiz_attempt_api_v1_admin_customers__customer_ref__quiz_attempts__lms_attempt_id__get";
type GetCpdOp = "get_cpd_template_api_v1_admin_certificates_cpd_template_get";
type PutCpdOp = "put_cpd_template_api_v1_admin_certificates_cpd_template_put";
type CpdPreviewOp = "preview_cpd_template_html_api_v1_admin_certificates_cpd_template_preview_post";
type SignaturesOp = "list_signatures_api_v1_admin_certificates_signatures_get";
type PutSignatureOp = "put_signature_api_v1_admin_certificates_signatures_put";
type IssuerOp = "get_certificate_issuer_api_v1_admin_certificates_issuer_get";
type LmsListOp = "list_lms_certificates_api_v1_admin_certificates_lms_get";
type LmsVisibilityOp =
  "set_lms_certificate_visibility_api_v1_admin_certificates_lms__public_code__visibility_put";

type LmsCustomerNameOp =
  "correct_customer_certificate_name_api_v1_admin_certificates_lms_customers__customer_id__name_put";

export type CertificateSettings = SuccessResponse<GetSettingsOp>;
export type CertificateSettingsInput = RequestBody<PutSettingsOp>;
export type CertificateSignatory = CertificateSettingsInput["signatories"][number];
export type CertificatePreviewInput = RequestBody<PreviewOp>;
export type CertificateRecipientsParams = QueryParams<RecipientsOp>;
export type CertificateRecipientPage = SuccessResponse<RecipientsOp>;
export type CertificateRecipient = CertificateRecipientPage["items"][number];
export type IssueCertificatesInput = RequestBody<IssueOp>;
export type IssueCertificatesResult = SuccessResponse<IssueOp>;
export type CertificatesParams = QueryParams<ListOp>;
export type CertificatePage = SuccessResponse<ListOp>;
export type IssuedCertificate = SuccessResponse<GetOp>;
export type CertificateRequirement = NonNullable<CertificateRecipient["requirements"]>[number];
/** LMS quizzes of a product's course(s), to pick the ones a certificate requires. */
export type ProductQuiz = SuccessResponse<QuizzesOp>["items"][number];
export type CustomerQuizAttemptsParams = QueryParams<AttemptsOp>;
export type CustomerQuizAttempt = SuccessResponse<AttemptsOp>["items"][number];
export type CustomerQuizAttemptDetail = SuccessResponse<AttemptOp>;
export type CertificateStatus = NonNullable<CertificatesParams["status"]>;
/** The official CPD certificate (page 2 of a certificate bought with the CPD add-on). */
export type CpdTemplate = SuccessResponse<GetCpdOp>;
export type CpdTemplateInput = RequestBody<PutCpdOp>;
export type CpdSignatory = CpdTemplateInput["signatories"][number];
export type CpdPreviewInput = RequestBody<CpdPreviewOp>;
/** A signatory's handwritten signature, printed above their name on every certificate (matched by name). */
export type CertificateSignature = SuccessResponse<SignaturesOp>["items"][number];
export type CertificateSignatureInput = RequestBody<PutSignatureOp>;
/**
 * Who issues certificates. `lms` (the default): the LMS issues them in its unified design and B2C only
 * distributes them (visibility, email, name); `b2c`: issued and managed here.
 */
export type CertificateIssuer = SuccessResponse<IssuerOp>["issuer"];
export type LmsCertificatesParams = QueryParams<LmsListOp>;
export type LmsAdminCertificatePage = SuccessResponse<LmsListOp>;
export type LmsAdminCertificate = LmsAdminCertificatePage["items"][number];
export type LmsCertificateVisibilityInput = RequestBody<LmsVisibilityOp>;
export type CustomerCertificateNameInput = RequestBody<LmsCustomerNameOp>;
export type CustomerCertificateName = SuccessResponse<LmsCustomerNameOp>;

export const certificatePaths = {
  settings: "admin/catalog/products/{product_ref}/certificate-settings",
  preview: "admin/catalog/products/{product_ref}/certificate-preview",
  previewPdf: "admin/catalog/products/{product_ref}/certificate-preview.pdf",
  recipients: "admin/catalog/products/{product_ref}/certificate-recipients",
  quizzes: "admin/catalog/products/{product_ref}/certificate-quizzes",
  customerAttempts: "admin/customers/{customer_ref}/quiz-attempts",
  customerAttempt: "admin/customers/{customer_ref}/quiz-attempts/{lms_attempt_id}",
  issue: "admin/certificates/issue",
  list: "admin/certificates",
  detail: "admin/certificates/{certificate_id}",
  pdf: "admin/certificates/{certificate_id}/pdf",
  revoke: "admin/certificates/{certificate_id}/revoke",
  reissue: "admin/certificates/{certificate_id}/reissue",
  rename: "admin/certificates/{certificate_id}/recipient-name",
  cpdTemplate: "admin/certificates/cpd-template",
  cpdPreview: "admin/certificates/cpd-template/preview",
  cpdPreviewPdf: "admin/certificates/cpd-template/preview.pdf",
  signatures: "admin/certificates/signatures",
  issuer: "admin/certificates/issuer",
  lmsList: "admin/certificates/lms",
  lmsCustomerName: "admin/certificates/lms/customers/{customer_id}/name",
  lmsVisibility: "admin/certificates/lms/{public_code}/visibility",
} as const;

export const certificateKeys = {
  all: ["learning", "certificates"] as const,
  settings: (productRef: string) => [...certificateKeys.all, "settings", productRef] as const,
  recipients: (productRef: string, params?: CertificateRecipientsParams) =>
    [...certificateKeys.all, "recipients", productRef, params ?? {}] as const,
  quizzes: (productRef: string) => [...certificateKeys.all, "quizzes", productRef] as const,
  customerAttempts: (customerRef: string, params?: CustomerQuizAttemptsParams) =>
    [...certificateKeys.all, "customer-attempts", customerRef, params ?? {}] as const,
  customerAttempt: (customerRef: string, attemptId: number) =>
    [...certificateKeys.all, "customer-attempt", customerRef, attemptId] as const,
  list: (params?: CertificatesParams) => [...certificateKeys.all, "list", params ?? {}] as const,
  detail: (certificateId: string) => [...certificateKeys.all, "detail", certificateId] as const,
  cpdTemplate: () => [...certificateKeys.all, "cpd-template"] as const,
  signatures: () => [...certificateKeys.all, "signatures"] as const,
  issuer: () => [...certificateKeys.all, "issuer"] as const,
  lmsList: (params?: LmsCertificatesParams) => [...certificateKeys.all, "lms", params ?? {}] as const,
};

export function getCertificateSettings(product_ref: string): Promise<CertificateSettings> {
  return apiGet(certificatePaths.settings, { path: { product_ref } });
}

/** `PUT .../certificate-settings`. Audited. */
export function saveCertificateSettings(
  product_ref: string,
  body: CertificateSettingsInput,
): Promise<CertificateSettings> {
  return apiPut(certificatePaths.settings, { path: { product_ref }, body });
}

/** Self-contained certificate HTML (fonts and images inlined) for an `srcdoc` iframe. */
export async function renderCertificatePreview(
  product_ref: string,
  body: CertificatePreviewInput,
  signal?: AbortSignal,
): Promise<string> {
  const response = await apiRaw("POST", certificatePaths.preview, { path: { product_ref }, body, signal });
  return response.text();
}

export async function renderCertificatePreviewPdf(product_ref: string, body: CertificatePreviewInput): Promise<Blob> {
  const response = await apiRaw("POST", certificatePaths.previewPdf, { path: { product_ref }, body });
  return response.blob();
}

export function listCertificateRecipients(
  product_ref: string,
  params: CertificateRecipientsParams = {},
): Promise<CertificateRecipientPage> {
  return apiGet(certificatePaths.recipients, { path: { product_ref }, query: params });
}

export async function listProductQuizzes(product_ref: string): Promise<ProductQuiz[]> {
  const page: SuccessResponse<QuizzesOp> = await apiGet(certificatePaths.quizzes, { path: { product_ref } });
  return page.items;
}

/** Finished LMS quiz attempts of a customer (synced from the LMS), newest first. */
export function listCustomerQuizAttempts(
  customer_ref: string,
  params: CustomerQuizAttemptsParams = {},
): Promise<SuccessResponse<AttemptsOp>> {
  return apiGet(certificatePaths.customerAttempts, { path: { customer_ref }, query: params });
}

/** One attempt with every answer, including the right option(s). */
export function getCustomerQuizAttempt(customer_ref: string, lms_attempt_id: number): Promise<CustomerQuizAttemptDetail> {
  return apiGet(certificatePaths.customerAttempt, { path: { customer_ref, lms_attempt_id } });
}

/** `POST /admin/certificates/issue` — by customer ids, or every eligible customer (`all_eligible`). Audited. */
export function issueCertificates(body: IssueCertificatesInput): Promise<IssueCertificatesResult> {
  return apiPost(certificatePaths.issue, { body });
}

export function listCertificates(params: CertificatesParams = {}): Promise<CertificatePage> {
  return apiGet(certificatePaths.list, { query: params });
}

export function getCertificate(certificate_id: string): Promise<IssuedCertificate> {
  return apiGet(certificatePaths.detail, { path: { certificate_id } });
}

export async function downloadCertificatePdf(certificate_id: string): Promise<Blob> {
  const response = await apiRaw("GET", certificatePaths.pdf, { path: { certificate_id } });
  return response.blob();
}

export function revokeCertificate(certificate_id: string, reason?: string): Promise<SuccessResponse<RevokeOp>> {
  return apiPost(certificatePaths.revoke, { path: { certificate_id }, body: { reason: reason?.trim() || null } });
}

/** Re-render with the product's current settings; the public code is kept. */
export function reissueCertificate(certificate_id: string): Promise<SuccessResponse<ReissueOp>> {
  return apiPost(certificatePaths.reissue, { path: { certificate_id } });
}

export function renameCertificateRecipient(certificate_id: string, name: string): Promise<SuccessResponse<RenameOp>> {
  return apiPatch(certificatePaths.rename, { path: { certificate_id }, body: { name } });
}

export function getCpdTemplate(): Promise<CpdTemplate> {
  return apiGet(certificatePaths.cpdTemplate);
}

/** `PUT /admin/certificates/cpd-template`. Applies to certificates rendered afterwards. Audited. */
export function saveCpdTemplate(body: CpdTemplateInput): Promise<CpdTemplate> {
  return apiPut(certificatePaths.cpdTemplate, { body });
}

/** Self-contained HTML of the draft CPD certificate for an `srcdoc` iframe. */
export async function renderCpdPreview(body: CpdPreviewInput, signal?: AbortSignal): Promise<string> {
  const response = await apiRaw("POST", certificatePaths.cpdPreview, { body, signal });
  return response.text();
}

export async function renderCpdPreviewPdf(body: CpdPreviewInput): Promise<Blob> {
  const response = await apiRaw("POST", certificatePaths.cpdPreviewPdf, { body });
  return response.blob();
}

export function getCertificateSignatures(): Promise<CertificateSignature[]> {
  return apiGet<SuccessResponse<SignaturesOp>>(certificatePaths.signatures).then((page) => page.items);
}

/** `PUT /admin/certificates/signatures`: upload (`image` data URI) or remove (`null`) a signature. Audited. */
export function saveCertificateSignature(body: CertificateSignatureInput): Promise<CertificateSignature[]> {
  return apiPut<SuccessResponse<PutSignatureOp>>(certificatePaths.signatures, { body }).then((page) => page.items);
}

export function getCertificateIssuer(): Promise<CertificateIssuer> {
  return apiGet<SuccessResponse<IssuerOp>>(certificatePaths.issuer).then((out) => out.issuer);
}

/** Certificates issued by the LMS, with whether learners see them. `q` matches code, email or name. */
export function listLmsCertificates(params: LmsCertificatesParams = {}): Promise<LmsAdminCertificatePage> {
  return apiGet(certificatePaths.lmsList, { query: params });
}

/**
 * `PUT /admin/certificates/lms/{public_code}/visibility`. Hidden = removed from the learner's certificates
 * page and download; public verification is unaffected. Audited.
 */
export function setLmsCertificateVisibility(
  public_code: string,
  body: LmsCertificateVisibilityInput,
): Promise<LmsAdminCertificate> {
  return apiPut(certificatePaths.lmsVisibility, { path: { public_code }, body });
}

/**
 * `PUT /admin/certificates/lms/customers/{customer_id}/name`. Puts the name on every LMS certificate of the
 * customer (issued ones too) and in the LMS. `lms_updated: false` = the LMS gets it within minutes. Audited.
 */
export function correctCustomerCertificateName(
  customer_id: string,
  body: CustomerCertificateNameInput,
): Promise<CustomerCertificateName> {
  return apiPut(certificatePaths.lmsCustomerName, { path: { customer_id }, body });
}

export const certificateQueries = {
  issuer: () =>
    queryOptions({ queryKey: certificateKeys.issuer(), queryFn: getCertificateIssuer, staleTime: 5 * 60_000 }),
  lmsList: (params: LmsCertificatesParams = {}) =>
    queryOptions({ queryKey: certificateKeys.lmsList(params), queryFn: () => listLmsCertificates(params) }),
  cpdTemplate: () => queryOptions({ queryKey: certificateKeys.cpdTemplate(), queryFn: getCpdTemplate }),
  signatures: () => queryOptions({ queryKey: certificateKeys.signatures(), queryFn: getCertificateSignatures }),
  settings: (productRef: string) =>
    queryOptions({
      queryKey: certificateKeys.settings(productRef),
      queryFn: () => getCertificateSettings(productRef),
    }),
  recipients: (productRef: string, params: CertificateRecipientsParams = {}) =>
    queryOptions({
      queryKey: certificateKeys.recipients(productRef, params),
      queryFn: () => listCertificateRecipients(productRef, params),
    }),
  quizzes: (productRef: string) =>
    queryOptions({ queryKey: certificateKeys.quizzes(productRef), queryFn: () => listProductQuizzes(productRef) }),
  customerAttempts: (customerRef: string, params: CustomerQuizAttemptsParams = {}) =>
    queryOptions({
      queryKey: certificateKeys.customerAttempts(customerRef, params),
      queryFn: () => listCustomerQuizAttempts(customerRef, params),
    }),
  customerAttempt: (customerRef: string, attemptId: number) =>
    queryOptions({
      queryKey: certificateKeys.customerAttempt(customerRef, attemptId),
      queryFn: () => getCustomerQuizAttempt(customerRef, attemptId),
    }),
  list: (params: CertificatesParams = {}) =>
    queryOptions({ queryKey: certificateKeys.list(params), queryFn: () => listCertificates(params) }),
  detail: (certificateId: string) =>
    queryOptions({ queryKey: certificateKeys.detail(certificateId), queryFn: () => getCertificate(certificateId) }),
};

/** Opens a PDF blob in a new tab (falls back to a download when pop-ups are blocked). */
export function openPdfBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const opened = window.open(url, "_blank", "noopener");
  if (!opened) {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
