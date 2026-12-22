import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { legacyUrlsQuery, productKeys, saveLegacyUrls, type LegacyUrls } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Button, Card, ErrorAlert, Field, FormActions, Loading } from "@/components/ui/kit";

const MAX_URLS = 50;

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * Old-site links that open this product now, one per line. Customers still hold links such as
 * `www.emasteryacademy.com/courses/course?coursetitle=MLTD&id=398`; the storefront redirects each to this
 * product's page while it is published. A link is compared without its host, case-insensitively, by
 * the query parameters it names (others, like utm_*, are ignored).
 */
export function LegacyUrlsEditor({ productRef }: { productRef: string }) {
  const t = useT();
  const query = useQuery(legacyUrlsQuery(productRef));
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorAlert error={query.error} title={t("تعذّر تحميل الروابط القديمة", "Couldn't load the old links")} />;
  return <LegacyUrlsForm key={query.dataUpdatedAt} productRef={productRef} saved={query.data} />;
}

function LegacyUrlsForm({ productRef, saved }: { productRef: string; saved: LegacyUrls }) {
  const t = useT();
  const queryClient = useQueryClient();
  const initial = saved.items.map((item) => item.url).join("\n");
  const [text, setText] = useState(initial);
  const lines = linesOf(text);
  const dirty = lines.join("\n") !== linesOf(initial).join("\n");
  const tooMany = lines.length > MAX_URLS;
  const editable = can("catalog.update");

  const save = useMutation({
    mutationFn: () => saveLegacyUrls(productRef, lines),
    onSuccess: (next) => {
      queryClient.setQueryData(productKeys.legacyUrls(productRef), next);
      toast.success(t("حُفظت الروابط القديمة", "Old links saved"));
    },
  });

  return (
    <Card title={t("الروابط القديمة", "Old links")}>
      <form
        className="ma-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty && !tooMany) save.mutate();
        }}
      >
        <Field
          id="legacy-urls"
          type="textarea"
          rows={Math.min(10, Math.max(3, lines.length + 1))}
          dir="ltr"
          label={t("روابط من الموقع القديم تفتح هذا المنتج", "Links from the old site that open this product")}
          value={text}
          onChange={setText}
          disabled={!editable}
          placeholder="https://www.emasteryacademy.com/courses/course?coursetitle=MLTD&id=398"
          error={tooMany ? t(`الحد الأقصى ${MAX_URLS} رابطًا`, `At most ${MAX_URLS} links`) : undefined}
          hint={t(
            "رابط في كل سطر. يُحوَّل العميل إلى صفحة هذا المنتج ما دام منشورًا. يُقارن الرابط دون النطاق ودون اعتبار لحالة الأحرف، وتُتجاهل المعاملات الإضافية مثل utm.",
            "One link per line. Customers are redirected to this product's page while it is published. Links are compared without the host, case-insensitively; extra parameters such as utm are ignored.",
          )}
        />
        <ErrorAlert error={save.error} title={t("تعذّر حفظ الروابط القديمة", "Couldn't save the old links")} />
        {editable ? (
          <FormActions>
            <Button
              type="submit"
              kind="primary"
              icon="check"
              disabled={save.isPending || !dirty || tooMany}
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ الروابط", "Save links")}
            />
            {dirty ? <Button kind="ghost" label={t("تجاهل التغييرات", "Discard changes")} onClick={() => setText(initial)} /> : null}
          </FormActions>
        ) : null}
      </form>
    </Card>
  );
}
