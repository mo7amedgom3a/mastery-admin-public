import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { labEngineKeys, saveAppFromLab, type AppChrome, type AppEngineConfig } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Alert, Button, Card, Dl, ErrorAlert, Field } from "@/components/ui/kit";
import { SelectField } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";

import { SchemaForm, type JsonSchema, type SchemaIssue } from "../schema-form";
import { AppPreviewCard } from "./app-preview";

type Block = { type?: string; props?: { template?: unknown }; children?: Block[] };
type Page = { id?: string; blocks?: Block[] };

function countBlocks(blocks: Block[] | undefined, test: (block: Block) => boolean): number {
  return (blocks ?? []).reduce((total, block) => total + (test(block) ? 1 : 0) + countBlocks(block.children, test), 0);
}

const CHROME: { value: AppChrome; ar: string; en: string }[] = [
  { value: "full", ar: "الإطار الكامل: العنوان وشريط المراحل", en: "Full frame: title and step trail" },
  { value: "minimal", ar: "شريط رفيع: رجوع، عنوان، وقت", en: "Thin bar: back, title, time" },
  { value: "none", ar: "بلا إطار: التطبيق يملأ الصفحة", en: "No frame: the app fills the page" },
];

/**
 * The config of an app engine (runtime `app`): what the app is, how much lab frame shows around it,
 * the form of one scenario's data and its defaults, with the app running on those defaults. The app
 * itself (pages and code) is edited in the lab it was saved from, then brought back with "Update".
 */
export function AppEngineConfigTab({
  engineId,
  name,
  definition,
  config,
  issues,
  canWrite,
  dirty,
  onChange,
}: {
  engineId: string;
  name: string;
  /** The whole unsaved engine draft: the preview runs it. */
  definition: Record<string, unknown>;
  config: AppEngineConfig;
  issues: SchemaIssue[];
  canWrite: boolean;
  dirty: boolean;
  onChange: (config: AppEngineConfig) => void;
}) {
  const t = useT();
  const queryClient = useQueryClient();
  const app = (config.app ?? {}) as { pages?: Page[]; variables?: unknown[]; events?: unknown[]; metrics?: unknown[]; result?: { page?: string } | null; runs?: unknown[] };
  const pages = app.pages ?? [];
  const source = config.source ?? null;
  const schema = (config.scenario_schema ?? { type: "object", properties: {} }) as JsonSchema;
  const defaults = useMemo(() => config.defaults ?? {}, [config.defaults]);
  const under = (prefix: string) => issues.filter((issue) => issue.path.startsWith(prefix)).map((issue) => ({ ...issue, path: issue.path.slice(prefix.length) }));

  const update = useMutation({
    mutationFn: () => saveAppFromLab({ lab_id: source?.lab_id ?? "", scenario_key: source?.scenario_key ?? null, engine_id: engineId }),
    onSuccess: () => {
      toast.success(t("حُدّث التطبيق من المختبر المصدر", "The app was updated from its source lab"));
      void queryClient.invalidateQueries({ queryKey: labEngineKeys.all });
    },
  });

  if (!pages.length) {
    return (
      <Alert kind="warning" title={t("لا تطبيق في هذا المحرّك بعد", "This engine has no app yet")}>
        {t(
          "ابنِ التطبيق كمختبر بلوكات عادي وجرّبه، ثم من صفحة ذلك المختبر اختر «حفظ كتطبيق». يمكن للمساعد الذكي فعل ذلك أيضًا (apps.save_from_lab).",
          "Build the app as a normal blocks lab and try it, then choose “Save as app” on that lab's page. The AI assistant can do it too (apps.save_from_lab).",
        )}
      </Alert>
    );
  }

  return (
    <>
      <Card
        title={t("التطبيق", "The app")}
        actions={
          source?.lab_id ? (
            <span className="ma-cell-flex" style={{ gap: 6, flexWrap: "wrap" }}>
              <Button sm kind="ghost" icon="edit" label={t("فتح المختبر المصدر", "Open the source lab")} href={`/learning/labs/${source.lab_id}/edit?tab=builder`} />
              {canWrite ? (
                <Button
                  sm
                  kind="soft"
                  icon="refresh"
                  label={update.isPending ? t("جارٍ التحديث…", "Updating…") : t("تحديث من المختبر المصدر", "Update from the source lab")}
                  disabled={dirty || update.isPending}
                  onClick={() => update.mutate()}
                />
              ) : null}
            </span>
          ) : null
        }
      >
        <p className="ma-help" style={{ marginBlockStart: 0 }}>
          {t(
            "التطبيق مختبر كامل محفوظ للاستخدام المتكرّر: صفحاته وواجهته وحالته وتقييمه هنا، وكل مختبر مبني عليه يحمل بيانات فقط. لتعديل الصفحات أو الكود عدّل المختبر المصدر ثم حدّث من هنا.",
            "The app is a whole lab saved for reuse: its pages, UI, state and scoring live here, and every lab built on it holds data only. To change pages or code, edit the source lab, then update from here.",
          )}
        </p>
        <Dl
          rows={[
            [t("الصفحات", "Pages"), <bdi key="p">{pages.map((page) => page.id).join(" · ")}</bdi>],
            [t("واجهات مخصّصة (كود)", "Custom UI blocks (code)"), String(pages.reduce((total, page) => total + countBlocks(page.blocks, (block) => block.type === "surface" && !block.props?.template), 0))],
            [t("قوالب معتمدة", "Approved templates used"), String(pages.reduce((total, page) => total + countBlocks(page.blocks, (block) => block.type === "surface" && Boolean(block.props?.template)), 0))],
            [t("المتغيّرات · الأحداث · المقاييس", "Variables · events · metrics"), `${app.variables?.length ?? 0} · ${app.events?.length ?? 0} · ${app.metrics?.length ?? 0}`],
            [t("شاشة النتيجة", "Result screen"), app.result?.page ? <bdi key="r">{app.result.page}</bdi> : t("القياسية", "Standard")],
            [t("تجارب التحقق المعلنة", "Declared playthroughs"), String(app.runs?.length ?? 0)],
            [t("المختبر المصدر", "Source lab"), source?.lab_slug ? <bdi key="s">{source.lab_slug}</bdi> : "—"],
          ]}
        />
        {dirty && source?.lab_id ? <p className="ma-help">{t("احفظ تعديلاتك قبل التحديث من المختبر المصدر.", "Save your edits before updating from the source lab.")}</p> : null}
        {update.error ? <ErrorAlert error={update.error} /> : null}
      </Card>

      <Card title={t("الإطار والوصف", "Frame and usage")}>
        <div className="ma-field">
          <span className="ma-label">{t("إطار المختبر حول التطبيق", "Lab frame around the app")}</span>
          <SelectField
            label={t("إطار المختبر حول التطبيق", "Lab frame around the app")}
            size="md"
            fullWidth
            value={config.chrome ?? "full"}
            onChange={(value) => {
              if (canWrite) onChange({ ...config, chrome: value });
            }}
            options={CHROME.map((item) => ({ value: item.value, label: t(item.ar, item.en) }))}
          />
        </div>
        <Field
          id="app-usage"
          type="textarea"
          rows={4}
          label={t("ما الذي يدرّب عليه التطبيق وماذا يفعل كل إعداد", "What the app trains and what each setting does")}
          hint={t("يقرؤه من يكتب السيناريوهات، بشرًا ومساعدين.", "Read by whoever writes scenarios, people and assistants.")}
          value={config.usage ?? ""}
          readOnly={!canWrite}
          onChange={(usage) => onChange({ ...config, usage })}
        />
      </Card>

      <Card title={t("نموذج بيانات السيناريو", "The form of one scenario's data")}>
        <p className="ma-help" style={{ marginBlockStart: 0 }}>
          {t(
            "مخطط JSON لما يملؤه كاتب السيناريو. الواجهة المخصّصة تقرأ القيم من lab.props، والمفتاح الذي يطابق معرّف متغيّر يحدّد قيمته الابتدائية.",
            "A JSON Schema of what a scenario author fills. Custom UI reads the values from lab.props, and a key that is the id of a variable sets its start value.",
          )}
        </p>
        <SchemaForm
          schema={{ type: "object", additionalProperties: true }}
          value={config.scenario_schema ?? { type: "object", properties: {} }}
          onChange={(next) => onChange({ ...config, scenario_schema: (next ?? {}) as Record<string, unknown> })}
          issues={under("/definition/config/scenario_schema")}
        />
      </Card>

      <Card title={t("البيانات الافتراضية", "Default data")}>
        <p className="ma-help" style={{ marginBlockStart: 0 }}>
          {t("يبدأ بها كل سيناريو جديد، وتكمل ما لا يحدّده السيناريو.", "Every new scenario starts with these, and they fill what a scenario leaves out.")}
        </p>
        <SchemaForm
          schema={schema}
          value={defaults}
          onChange={(next) => onChange({ ...config, defaults: (next ?? {}) as Record<string, unknown> })}
          issues={under("/definition/config/defaults")}
        />
      </Card>

      <AppPreviewCard
        engineId={engineId}
        name={name}
        definition={definition}
        data={null}
        help={t(
          "التطبيق بالبيانات الافتراضية كما يراه المتدرّب. الأحداث والتقييم يمرّان على المحرّك الحقيقي ولا يُحفظ شيء.",
          "The app on its default data, as a learner sees it. Events and scoring go through the real engine and nothing is saved.",
        )}
      />
    </>
  );
}
