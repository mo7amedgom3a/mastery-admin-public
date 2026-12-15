import { useQuery } from "@tanstack/react-query";

import { certificateQueries, type CertificateIssuer } from "@/lib/api";

/**
 * Who issues certificates, as the backend reports it. While loading or on error this is `"lms"` (the
 * backend's default), so the B2C management UI (issue, revoke, templates, signatures) never flashes.
 */
export function useCertificateIssuer(): CertificateIssuer {
  const query = useQuery(certificateQueries.issuer());
  return query.data === "b2c" ? "b2c" : "lms";
}
