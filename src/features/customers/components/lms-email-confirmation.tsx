import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getLmsEmailConfirmation,
  lmsEmailKeys,
  setLmsEmailConfirmation,
  type LmsEmailAccount,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useCan } from "@/lib/permissions";
import { lmsEmailBadge, LMS_STOPPED_BADGE } from "@/lib/status";
import { Badge, Button } from "@/components/ui/kit";

/*
 * The LMS account's e-mail confirmation (`AspNetUsers.EmailConfirmed`). The LMS refuses to sign in an
 * unconfirmed account and the customer only sees the generic sign-in error, so the team confirms it here.
 * Every change is written to the live LMS and audited.
 */

/** Confirm (or undo) one account's e-mail in the LMS; asks first, then refreshes every LMS e-mail list. */
export function LmsEmailToggle({ account, sm = true }: { account: LmsEmailAccount; sm?: boolean }) {
  const t = useT();
  const queryClient = useQueryClient();
  const canWrite = useCan("customers.write");
  const mutation = useMutation({
    mutationFn: (confirmed: boolean) => setLmsEmailConfirmation(account.lms_user_id, confirmed),
    onSuccess: (updated) => {
      queryClient.setQueryData(lmsEmailKeys.account(account.lms_user_id), updated);
      queryClient.invalidateQueries({ queryKey: lmsEmailKeys.all });
    },
  });
  if (!canWrite) return null;

  const confirm = !account.email_confirmed;
  const question = confirm
    ? t(
        `تأكيد بريد ${account.email ?? account.lms_user_id} في المنصة؟ سيتمكن العميل من تسجيل الدخول.`,
        `Confirm ${account.email ?? account.lms_user_id} in the LMS? The customer will be able to sign in.`,
      )
    : t(
        `إلغاء تأكيد بريد ${account.email ?? account.lms_user_id}؟ لن يتمكن العميل من تسجيل الدخول.`,
        `Unconfirm ${account.email ?? account.lms_user_id}? The customer will not be able to sign in.`,
      );
  return (
    <span className="ma-cell-flex">
      <Button
        sm={sm}
        kind={confirm ? "primary" : "ghost"}
        icon={confirm ? "check" : undefined}
        label={confirm ? t("تأكيد البريد", "Confirm e-mail") : t("إلغاء التأكيد", "Unconfirm")}
        disabled={mutation.isPending}
        onClick={() => {
          if (window.confirm(question)) mutation.mutate(confirm);
        }}
      />
      {mutation.error ? <span className="ma-help ma-help--error">{t("تعذّر الحفظ في المنصة", "Could not save in the LMS")}</span> : null}
    </span>
  );
}

/** The detail-page value: status badge, stopped warning and the toggle. */
export function LmsEmailConfirmationValue({ lmsUserId }: { lmsUserId: number }) {
  const t = useT();
  const query = useQuery({
    queryKey: lmsEmailKeys.account(lmsUserId),
    queryFn: () => getLmsEmailConfirmation(lmsUserId),
    retry: false,
  });
  if (query.isLoading) return <span className="ma-cell-sub">…</span>;
  if (query.error || !query.data) return <span className="ma-cell-sub">{t("تعذّرت قراءة المنصة", "LMS not reachable")}</span>;
  const account = query.data;
  return (
    <span className="ma-cell-flex">
      <Badge def={lmsEmailBadge(account.email_confirmed)} />
      {account.lms_stopped ? <Badge def={LMS_STOPPED_BADGE} /> : null}
      <LmsEmailToggle account={account} />
    </span>
  );
}

