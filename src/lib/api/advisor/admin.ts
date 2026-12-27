import { queryOptions } from "@tanstack/react-query";

import { apiGet, apiPost, apiPut } from "@/lib/api/client";
import type { RequestBody, SuccessResponse } from "@/lib/api/operation-types";

/** What the storefront advisor knows: its common questions and what it read in the diplomas' brochures. */

type FaqsOp = "admin_get_advisor_faqs_api_v1_admin_advisor_faqs_get";
type ReplaceFaqsOp = "admin_replace_advisor_faqs_api_v1_admin_advisor_faqs_put";
type KnowledgeOp = "admin_list_advisor_knowledge_api_v1_admin_advisor_knowledge_get";
type CorrectOp = "admin_correct_advisor_knowledge_api_v1_admin_advisor_knowledge__product_id__put";
type ReadOp = "admin_read_advisor_brochure_api_v1_admin_advisor_knowledge__product_id__read_post";

export type AdvisorFaqs = SuccessResponse<FaqsOp>;
export type AdvisorFaqItem = AdvisorFaqs["faqs"][number];
export type ProgramKnowledgeItem = SuccessResponse<KnowledgeOp>["items"][number];
export type ProgramKnowledge = ProgramKnowledgeItem["knowledge"];

export const advisorPaths = {
  faqs: "admin/advisor/faqs",
  knowledge: "admin/advisor/knowledge",
  program: "admin/advisor/knowledge/{product_id}",
  read: "admin/advisor/knowledge/{product_id}/read",
} as const;

export const advisorKeys = {
  all: ["advisor"] as const,
  faqs: () => [...advisorKeys.all, "faqs"] as const,
  knowledge: () => [...advisorKeys.all, "knowledge"] as const,
};

export const getAdvisorFaqs = (): Promise<AdvisorFaqs> => apiGet(advisorPaths.faqs);
/** An empty list restores the built-in questions. */
export const replaceAdvisorFaqs = (body: RequestBody<ReplaceFaqsOp>): Promise<SuccessResponse<ReplaceFaqsOp>> =>
  apiPut(advisorPaths.faqs, { body });
export const listAdvisorKnowledge = (): Promise<SuccessResponse<KnowledgeOp>> => apiGet(advisorPaths.knowledge);
export const correctAdvisorKnowledge = (productId: string, body: RequestBody<CorrectOp>): Promise<SuccessResponse<CorrectOp>> =>
  apiPut(advisorPaths.program, { path: { product_id: productId }, body });
/** Runs in the background: the list shows the new reading about a minute later. */
export const readAdvisorBrochure = (productId: string): Promise<SuccessResponse<ReadOp>> =>
  apiPost(advisorPaths.read, { path: { product_id: productId } });

export const advisorQueries = {
  faqs: () => queryOptions({ queryKey: advisorKeys.faqs(), queryFn: getAdvisorFaqs }),
  knowledge: () => queryOptions({ queryKey: advisorKeys.knowledge(), queryFn: listAdvisorKnowledge }),
};
