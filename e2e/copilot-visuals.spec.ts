import { expect, test } from "@playwright/test";

/**
 * Copilot output engines against the running dev stack:
 *  1. a reply with a chart, a sortable table, KPI tiles and an Excel file card (the turn is stubbed, the
 *     file link too: no model call, no storage);
 *  2. an Excel workbook attached from the composer goes through the real upload (the API parses it into
 *     sheets) and shows as a sheet chip.
 */
const sse = (...events: Record<string, unknown>[]) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

const chart = {
  type: "visual",
  id: "v-chart",
  kind: "chart",
  source: "analytics_timeseries",
  spec: {
    kind: "bar",
    title: "الزوار يوميًا",
    subtitle: "آخر 7 أيام",
    x_key: "day",
    series: [{ key: "visitors", label: "الزوار" }],
    rows: [
      { day: "12-07", visitors: 120 },
      { day: "12-08", visitors: 180 },
      { day: "12-09", visitors: 150 },
    ],
    unit: null,
  },
};

const table = {
  type: "visual",
  id: "v-table",
  kind: "table",
  source: "catalog_insights",
  spec: {
    title: "أفضل الدورات",
    columns: [
      { key: "course", label: "الدورة", type: "text" },
      { key: "revenue", label: "الإيراد", type: "money" },
    ],
    rows: [
      { course: "التفاوض المتقدم", revenue: 6100 },
      { course: "إدارة المبيعات", revenue: 9800 },
    ],
    currency: "USD",
  },
};

const kpis = {
  type: "visual",
  id: "v-kpis",
  kind: "kpis",
  source: "reports_dashboard",
  spec: { title: "اليوم", items: [{ label: "الطلبات", value: 42, delta_percent: 12.5 }, { label: "الإيراد", value: 3150, unit: "USD" }] },
};

const file = {
  type: "file",
  id: "0d4f3c52-8a6b-4c5e-9d0f-1a2b3c4d5e6f",
  kind: "xlsx",
  title: "أفضل الدورات",
  filename: "mastery-report.xlsx",
  size: 18432,
  expires_at: "2099-01-01T00:00:00Z",
};

test.describe("copilot visuals and files", () => {
  test("renders a chart, a sortable table, KPI tiles and downloads the agent's Excel file", async ({ page }) => {
    await page.route("**/api/v1/admin/agents/turns", (route) =>
      route.fulfill({
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
        body: sse(
          { type: "run_started", thread_id: null, specialist: "insights", routed_by: "route", engines: ["chart", "table", "kpis", "xlsx"] },
          { type: "tool_call", id: "c1", name: "analytics_timeseries", label: { ar: "قراءة الزيارات", en: "Read visits" }, arguments: {}, step: 1 },
          { type: "tool_result", id: "c1", name: "analytics_timeseries", ok: true, step: 1 },
          chart,
          table,
          kpis,
          file,
          {
            type: "final",
            thread_id: null,
            run_id: "r1",
            specialist: "insights",
            outcome: "answered",
            answer: "هذه أرقام الأسبوع.",
            stop_reason: "answer",
            tool_calls: 4,
            usage: {},
            proposals: [],
          },
        ),
      }),
    );
    let linkAsked = false;
    await page.route(`**/api/v1/admin/agents/files/${file.id}`, (route) => {
      linkAsked = true;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ file_id: file.id, kind: "xlsx", title: file.title, filename: file.filename, size: file.size, url: "/__agent-file.xlsx", expires_in: 600 }),
      });
    });
    await page.route("**/__agent-file.xlsx", (route) =>
      route.fulfill({ status: 200, contentType: "application/octet-stream", body: "PK", headers: { "Content-Disposition": `attachment; filename="${file.filename}"` } }),
    );

    await page.goto("/analytics/sales");
    await page.locator(".ma-agent-launcher").first().click();
    await page.getByRole("textbox", { name: /رسالتك|Your message/ }).fill("ارسم الزوار وأفضل الدورات وصدّرها Excel");
    await page.keyboard.press("Enter");

    const visuals = page.getByTestId("agent-visual");
    await expect(visuals).toHaveCount(3);
    await expect(visuals.nth(0)).toContainText("الزوار يوميًا");
    await expect(visuals.nth(0).locator(".recharts-surface").first()).toBeVisible();
    // The card names the step the numbers came from (its label, not the tool's internal name).
    await expect(visuals.nth(0)).toContainText(/قراءة الزيارات|Read visits/);

    const rows = visuals.nth(1).locator("tbody tr");
    await expect(rows.first()).toContainText("التفاوض المتقدم");
    await visuals.nth(1).getByRole("button", { name: "الإيراد" }).click();
    await expect(rows.first()).toContainText("إدارة المبيعات");
    await expect(rows.first()).toContainText("$9,800.00");

    await expect(page.getByTestId("agent-kpi")).toHaveCount(2);
    await expect(page.getByTestId("agent-kpi").first()).toContainText("12.5%");

    const card = page.getByTestId("agent-file");
    await expect(card).toHaveAttribute("data-kind", "xlsx");
    await expect(card).toContainText("أفضل الدورات");
    const download = page.waitForEvent("download");
    await card.getByRole("button", { name: /تنزيل|Download/ }).click();
    expect((await download).suggestedFilename()).toBe(file.filename);
    expect(linkAsked).toBe(true);
  });

  test("attaches an Excel workbook through the real upload and shows it as a sheet", async ({ page }) => {
    const ExcelJS = (await import("exceljs")).default;
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("المبيعات");
    sheet.addRow(["الشهر", "الإيرادات"]);
    sheet.addRow(["يناير", 12000]);
    sheet.addRow(["فبراير", 13850]);
    book.addWorksheet("الدورات").addRow(["الدورة", "السعر"]).commit();
    const buffer = Buffer.from(await book.xlsx.writeBuffer());

    await page.goto("/analytics/sales");
    await page.locator(".ma-agent-launcher").first().click();
    await page.getByRole("button", { name: /إرفاق ملف أو رابط|Attach a file or link/ }).click();
    const input = page.locator('input[type="file"]').first();
    await expect(input).toHaveAttribute("accept", /\.xlsx/);
    const upload = page.waitForResponse((response) => response.url().includes("/admin/content-sources/upload"));
    await input.setInputFiles({
      name: "e2e-sales.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer,
    });
    const response = await upload;
    expect(response.ok(), await response.text()).toBeTruthy();
    const source = await response.json();
    expect(source.content_type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(source.page_count).toBe(2);
    await expect(page.getByText(/2 ورقة|2 sheets/)).toBeVisible();

    // The library keeps the parsed workbook; remove the e2e upload.
    const removed = await page.request.delete(`/api/v1/admin/content-sources/${source.source_id}`, {
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(removed.ok()).toBeTruthy();
  });
});
