import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  accessKeys,
  securityKeys,
  securityQueries,
  setPolicyStatements,
  type AdminPolicy,
  type PolicyStatements,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, ErrorAlert, Loading } from "@/components/ui/kit";
import { Modal } from "@/components/ui/modal";

import { PolicySimulator } from "./policy-simulator";
import { cleanStatements } from "./policy-utils";
import { StatementsEditor } from "./statements-editor";

/** Dynamic rules of one policy (deny, conditions, records) with a simulator for the unsaved draft. */
export function PolicyRulesModal({
  open,
  onOpenChange,
  policy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  policy: AdminPolicy | null;
}) {
  const t = useT();
  const loaded = useQuery({ ...securityQueries.statements(policy?.policy_id ?? ""), enabled: open && Boolean(policy) });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={t(`قواعد السياسة: ${policy?.name ?? ""}`, `Policy rules: ${policy?.name ?? ""}`)}
      description={t(
        "قواعد ديناميكية فوق الصلاحيات: منع، شروط (وقت، دولة، عنوان IP، تحقق ثنائي) وسجلات محددة. جرّبها في المحاكي قبل الحفظ.",
        "Dynamic rules on top of scopes: deny, conditions (time, country, IP, MFA) and specific records. Try them in the simulator before saving.",
      )}
    >
      {loaded.data && policy ? (
        <RulesForm key={loaded.dataUpdatedAt} policy={policy} loaded={loaded.data} onDone={() => onOpenChange(false)} />
      ) : loaded.isLoading ? (
        <Loading />
      ) : (
        <ErrorAlert error={loaded.error} title={t("تعذّر تحميل القواعد", "Couldn't load the rules")} />
      )}
    </Modal>
  );
}

function RulesForm({ policy, loaded, onDone }: { policy: AdminPolicy; loaded: PolicyStatements; onDone: () => void }) {
  const t = useT();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(loaded.statements);
  const save = useMutation({
    mutationFn: () => setPolicyStatements(policy.policy_id, cleanStatements(draft)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: securityKeys.all });
      queryClient.invalidateQueries({ queryKey: accessKeys.all });
      onDone();
    },
  });
  const readOnly = !loaded.can_manage;
  const valid = draft.every((statement) => statement.actions.length > 0);

  return (
    <div className="ma-stack">
      <StatementsEditor value={draft} onChange={setDraft} readOnly={readOnly} />
      <ErrorAlert error={save.error} title={t("تعذّر حفظ القواعد", "Couldn't save the rules")} />
      <div className="ma-row" style={{ gap: 8, justifyContent: "flex-end" }}>
        <Button label={t("إغلاق", "Close")} onClick={onDone} />
        {!readOnly ? (
          <Button
            kind="primary"
            icon="check"
            label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ القواعد", "Save rules")}
            disabled={!valid || save.isPending}
            onClick={() => save.mutate()}
          />
        ) : null}
      </div>
      <PolicySimulator
        draftPolicyId={policy.policy_id}
        draftStatements={draft}
        defaultActions={draft[0]?.actions.filter((action) => !action.includes("*"))}
      />
    </div>
  );
}
