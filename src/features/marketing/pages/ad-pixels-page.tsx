import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { adPixelsQuery, saveAdPixel, type AdPixel, type AdPixelList } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { toast } from "@/components/ui/toast";
import { Badge, Button, Card, ErrorAlert, Field, FormActions, Loading, PageHead } from "@/components/ui/kit";

type Platform = AdPixel["platform"];
type EventName = "sign_up" | "add_to_cart" | "purchase";

const PLATFORMS: Record<Platform, { name: { ar: string; en: string }; example: string; events?: { example: string } }> = {
  meta: { name: { ar: "ميتا (فيسبوك وإنستغرام)", en: "Meta (Facebook & Instagram)" }, example: "123456789012345" },
  snapchat: { name: { ar: "سناب شات", en: "Snapchat" }, example: "00000000-0000-0000-0000-000000000000" },
  tiktok: { name: { ar: "تيك توك", en: "TikTok" }, example: "ABCDEF0123456789ABCD" },
  x: { name: { ar: "إكس (تويتر)", en: "X (Twitter)" }, example: "abc12", events: { example: "tw-abc12-def34" } },
  google_ads: { name: { ar: "إعلانات جوجل", en: "Google Ads" }, example: "AW-1234567890", events: { example: "AbCdEfGhIjKlMnOp" } },
};

const EVENTS: Record<EventName, { ar: string; en: string }> = {
  sign_up: { ar: "إنشاء حساب", en: "Sign up" },
  add_to_cart: { ar: "إضافة إلى السلة", en: "Add to cart" },
  purchase: { ar: "شراء", en: "Purchase" },
};
const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

/** Marketing → Ad pixels: which ad platforms the storefront reports visits and sales to. */
export function AdPixelsPage() {
  const t = useT();
  const query = useQuery(adPixelsQuery());
  return (
    <>
      <PageHead
        title={t("بكسلات الإعلانات", "Ad pixels")}
        sub={t(
          "منصات الإعلانات التي يرسل إليها المتجر الزيارات والتسجيل والإضافة إلى السلة وبدء الدفع والشراء. تصل قيمة كل عملية شراء بالدولار، ومنها تحسب المنصة العائد على الإعلان (ROAS).",
          "The ad platforms the storefront reports visits, sign-ups, cart adds, checkouts and purchases to. Every purchase carries its value in US dollars, which the platform uses for ROAS.",
        )}
      />
      {query.isPending ? <Loading /> : null}
      <ErrorAlert error={query.error} title={t("تعذّر تحميل البكسلات", "Couldn't load the pixels")} />
      {query.data?.items.map((pixel) => <PixelForm key={pixel.platform} saved={pixel} />)}
    </>
  );
}

function PixelForm({ saved }: { saved: AdPixel }) {
  const t = useT();
  const queryClient = useQueryClient();
  const { name, example, events: eventIds } = PLATFORMS[saved.platform];
  const editable = can("marketing.write");
  const initial = { pixelId: saved.pixel_id ?? "", enabled: saved.is_enabled ?? true, events: saved.events ?? {} };
  const [draft, setDraft] = useState(initial);
  const eventOf = (source: typeof initial, event: EventName) => source.events[event] ?? "";
  const dirty =
    draft.pixelId.trim() !== initial.pixelId ||
    draft.enabled !== initial.enabled ||
    EVENT_NAMES.some((event) => eventOf(draft, event).trim() !== eventOf(initial, event));

  const save = useMutation({
    mutationFn: () =>
      saveAdPixel(saved.platform, { pixel_id: draft.pixelId.trim() || null, is_enabled: draft.enabled, events: draft.events }),
    onSuccess: (next) => {
      queryClient.setQueryData(adPixelsQuery().queryKey, (list: AdPixelList | undefined) =>
        list ? { ...list, items: list.items.map((item) => (item.platform === next.platform ? next : item)) } : list,
      );
      setDraft({ pixelId: next.pixel_id ?? "", enabled: next.is_enabled ?? true, events: next.events ?? {} });
      toast.success(t("حُفظ البكسل وحُدِّث المتجر", "Pixel saved and storefront updated"));
    },
  });

  const id = `pixel-${saved.platform}`;
  return (
    <Card
      title={t(name.ar, name.en)}
      actions={
        <Badge
          def={
            initial.enabled && initial.pixelId
              ? { label: { ar: "يعمل", en: "On" }, tone: "success" }
              : { label: { ar: "متوقف", en: "Off" }, tone: "neutral" }
          }
        />
      }
    >
      <form
        className="ma-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty) save.mutate();
        }}
      >
        <Field
          id={id}
          dir="ltr"
          label={t("معرّف البكسل", "Pixel ID")}
          value={draft.pixelId}
          placeholder={example}
          disabled={!editable}
          onChange={(pixelId) => setDraft((current) => ({ ...current, pixelId }))}
        />
        {eventIds
          ? EVENT_NAMES.map((event) => (
              <Field
                key={event}
                id={`${id}-${event}`}
                dir="ltr"
                label={
                  saved.platform === "x"
                    ? t(`معرّف حدث: ${EVENTS[event].ar}`, `Event ID: ${EVENTS[event].en}`)
                    : t(`تصنيف التحويل: ${EVENTS[event].ar}`, `Conversion label: ${EVENTS[event].en}`)
                }
                value={eventOf(draft, event)}
                placeholder={eventIds.example}
                disabled={!editable}
                hint={eventOf(draft, event) ? undefined : t("فارغ: لا يُرسل هذا الحدث إلى المنصة.", "Empty: this event isn't sent to the platform.")}
                onChange={(value) => setDraft((current) => ({ ...current, events: { ...current.events, [event]: value } }))}
              />
            ))
          : null}
        <label className="ma-check" htmlFor={`${id}-enabled`}>
          <input
            id={`${id}-enabled`}
            type="checkbox"
            checked={draft.enabled}
            disabled={!editable}
            onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))}
          />
          <span>{t("مفعّل في المتجر", "On in the storefront")}</span>
        </label>
        <ErrorAlert error={save.error} title={t("تعذّر حفظ البكسل", "Couldn't save the pixel")} />
        {editable ? (
          <FormActions>
            <Button
              type="submit"
              kind="primary"
              icon="check"
              disabled={!dirty || save.isPending}
              label={save.isPending ? t("جارٍ الحفظ…", "Saving…") : t("حفظ", "Save")}
            />
            {dirty ? <Button kind="ghost" label={t("تجاهل التغييرات", "Discard changes")} onClick={() => setDraft(initial)} /> : null}
          </FormActions>
        ) : null}
      </form>
    </Card>
  );
}
