import { test, expect, type Page } from "@playwright/test";

/** «الأتمتة». The API is answered here, so nothing is read, written or sent. */
test.use({ storageState: { cookies: [], origins: [] } });

const AT = "2026-12-28T10:00:00";
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-0000-0000-000000000000`;
const SALES = ["admin:orders:read", "admin:orders:write", "admin:emails:campaigns", "admin:whatsapp:read", "admin:whatsapp:send"];
const TEMPLATE = { name: "unpaid_reminder", language: "ar", category: "UTILITY", status: "approved", header: null, body: "Hi {{1}}, your order is waiting.", footer: "", buttons: [], variables: ["1"], samples: ["Sara"], unsupported: null, sendable: true };
const MESSAGE = { subject: "Your order is waiting", preheader: "", heading: "Hello", paragraphs: ["Still yours."], button_label: "Go", button_url: "", support_button: true };
const STEP = { wait_hours: 48, action: "email", message: MESSAGE };

type Write = { method: string; path: string; body: Record<string, unknown> | null };

async function open(page: Page, { scopes = SALES, path = "/sales/automation", flows = [] as Record<string, unknown>[] } = {}) {
  const writes: Write[] = [];
  const reads: URL[] = [];
  await page.addInitScript(() => localStorage.setItem("admin.lang", "en"));
  let tags = [
    { tag_id: uuid(1), code: "order_not_completed", name: "Order not completed", description: "Started an order", color: "warning", kind: "system", customers: 2 },
    { tag_id: uuid(2), code: null, name: "VIP", description: null, color: "info", kind: "manual", customers: 0 },
  ];
  const stages = [
    { stage_id: uuid(11), code: "new", name: "New", color: "info", kind: "open", position: 10, customers: 1 },
    { stage_id: uuid(12), code: "no_response", name: "No response", color: "warning", kind: "open", position: 20, customers: 0 },
    ...[14, 15, 16, 17].map((n) => ({ stage_id: uuid(n), code: null, name: `Stage ${n}`, color: "neutral", kind: "open", position: n + 6, customers: 0 })),
    { stage_id: uuid(13), code: "won", name: "Bought", color: "success", kind: "won", position: 30, customers: 0 },
  ];
  const label = (tag: (typeof tags)[number], source: string) => ({ tag_id: tag.tag_id, code: tag.code, name: tag.name, color: tag.color, kind: tag.kind, source, added_at: AT });
  const sara = { customer_id: uuid(21), email: "sara@example.test", full_name: "Sara", phone: null, whatsapp: "+966500000001", stage_id: uuid(11), moved_at: AT, at: AT, tags: [label(tags[0], "system")], order: { order_id: uuid(50), title: "HR Diploma", amount: 399, currency_code: "USD", status: "cancelled" } };
  const flowOf = () => ({ customer_id: sara.customer_id, stage_id: sara.stage_id, moved_at: AT, tags: sara.tags, history: [{ kind: "tag_added", at: AT, name: "Order not completed", detail: "system", reason: null, actor: null, actor_name: null }, { kind: "step_skipped", at: AT, name: "Reminder", detail: "whatsapp", reason: "no_number", actor: null, actor_name: null }] });
  const results = { customers: 0, running: 0, written: 0, bought: 0 };
  let items = flows.map((flow, index) => ({ workflow_id: uuid(70 + index), status: "draft", trigger_kind: "tag", trigger_id: uuid(1), steps: [STEP], stop_on_purchase: true, repeat_days: 30, revision: 1, updated_at: AT, problems: [], results, ...flow })) as Record<string, unknown>[];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const at = url.pathname.split("/api/v1/")[1];
    const method = request.method();
    reads.push(url);
    const body = method === "GET" || method === "DELETE" ? null : request.postDataJSON();
    if (method !== "GET" && !at.includes("auth/") && !at.endsWith("/preview")) writes.push({ method, path: at, body });
    if (at === "admin/me" || at === "admin/auth/me") return route.fulfill({ json: { admin_user_id: uuid(9), email: "sales@example.test", full_name: "Sales", status: "active", scopes, role_names: ["Sales"], roles: [], mfa_required: false, mfa_enabled: true } });
    const flow = at.split("admin/sales-flow/")[1];
    if (flow === "tags" && method === "POST") {
      const made = { tag_id: uuid(3), code: null, kind: "manual", customers: 0, ...body };
      tags = [...tags, made];
      return route.fulfill({ status: 201, json: made });
    }
    if (flow === "tags") return route.fulfill({ json: { items: tags } });
    if (flow === "stages") return route.fulfill({ json: { items: stages } });
    if (flow === "customers") {
      const mine = (!url.searchParams.get("stage_id") || url.searchParams.get("stage_id") === sara.stage_id) && (!url.searchParams.get("tag_id") || sara.tags.some((tag) => tag.tag_id === url.searchParams.get("tag_id")));
      return route.fulfill({ json: { items: mine ? [sara] : [], total: mine ? 1 : 0, limit: 20, offset: 0 } });
    }
    if (flow?.endsWith("/stage")) sara.stage_id = body.stage_id;
    if (flow?.endsWith("/tags") && method === "POST") sara.tags = [...sara.tags, label(tags.find((tag) => tag.tag_id === body.tag_id)!, "staff")];
    if (flow?.startsWith("customers/") && method === "DELETE") sara.tags = sara.tags.filter((tag) => !flow.endsWith(tag.tag_id));
    if (flow?.startsWith("customers/")) return route.fulfill({ json: flowOf() });
    if (flow === "workflows" && method === "POST") {
      items = [{ workflow_id: uuid(80), status: "draft", revision: 1, updated_at: AT, problems: [], results, ...body }, ...items];
      return route.fulfill({ status: 201, json: items[0] });
    }
    if (flow === "workflows") return route.fulfill({ json: { items, starters: [{ key: "order_not_completed", name: "Order not completed: e-mail after 2 days", description: "A friendly reminder.", tag_id: uuid(1), steps: [STEP] }], placeholders: { name: "First name" } } });
    if (flow?.endsWith("/runs")) return route.fulfill({ json: { items: [{ run_id: uuid(90), customer_id: sara.customer_id, full_name: "Sara", email: sara.email, status: "stopped", reason: "purchased", step_index: 1, messages_sent: 1, due_at: null, started_at: AT, ended_at: AT, last_action: "email", last_status: "sent", last_reason: null }], total: 1, limit: 25, offset: 0 } });
    if (flow?.endsWith("/status")) {
      items = items.map((item) => ({ ...item, status: body.status, revision: 2 }));
      return route.fulfill({ json: items[0] });
    }
    if (flow?.startsWith("workflows/")) return route.fulfill({ json: { ...items[0], waiting: 2 } });
    if (at === "admin/whatsapp/templates") return route.fulfill({ json: { remote: [TEMPLATE], drafts: [], starters: [] } });
    if (at === "admin/whatsapp/broadcast-fields") return route.fulfill({ json: { fields: [{ name: "name", label: "First name", sample: "Sara" }] } });
    if (at.endsWith("/preview")) return route.fulfill({ json: { ok: true, subject: "Your order is waiting", html: "<html><body>Hello</body></html>", text: "", findings: { errors: [], warnings: [] }, context_source: "given" } });
    if (at === "admin/emails/campaigns/options") return route.fulfill({ json: { order_statuses: {}, product_types: {}, statuses: {}, placeholders: {}, categories: {}, countries: [], currencies: [], max_recipients: 5000, presets: [] } });
    return route.fulfill({ json: { items: [], total: 0 } });
  });
  await page.goto(path);
  return { writes, reads };
}

async function choose(page: Page, scope: ReturnType<Page["locator"]>, label: string, option: string | RegExp) {
  await scope.getByRole("combobox", { name: label }).click();
  await page.getByRole("option", { name: option }).click();
}

test("a customer moves to another stage on the board", async ({ page }) => {
  const { writes } = await open(page);
  const first = page.locator(`[data-stage="${uuid(11)}"]`);
  await expect(first.getByText("Sara", { exact: true })).toBeVisible();
  await expect(first.getByText("HR Diploma")).toBeVisible();
  // The board scrolls, the page doesn't.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await first.getByLabel("Move to").selectOption({ label: "No response" });
  await expect(page.locator(`[data-stage="${uuid(12)}"]`).getByText("Sara", { exact: true })).toBeVisible();
  expect(writes).toEqual([{ method: "PUT", path: `admin/sales-flow/customers/${uuid(21)}/stage`, body: { stage_id: uuid(12) } }]);
});

test("the team tags a customer and takes a tag off; only team tags are offered", async ({ page }) => {
  const { writes } = await open(page);
  await page.getByRole("button", { name: "Tags and history: Sara" }).click();
  const dialog = page.locator(".ma-modal");
  await expect(dialog.getByText("“Reminder” skipped: Send a WhatsApp")).toBeVisible();
  await expect(dialog.getByText(/No WhatsApp number/)).toBeVisible();
  await dialog.getByRole("combobox", { name: "Add a tag" }).click();
  await expect(page.getByRole("option")).toHaveText(["Choose a tag", "VIP"]);
  await page.getByRole("option", { name: "VIP" }).click();
  await dialog.getByRole("button", { name: "Remove Order not completed" }).click();
  await expect(dialog.getByRole("button", { name: "Remove Order not completed" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Remove VIP" })).toBeVisible();
  expect(writes.map((write) => [write.method, write.path])).toEqual([
    ["POST", `admin/sales-flow/customers/${uuid(21)}/tags`],
    ["DELETE", `admin/sales-flow/customers/${uuid(21)}/tags/${uuid(1)}`],
  ]);
});

test("a new team tag; an automatic tag can't be deleted; a tag shows who has it", async ({ page }) => {
  const { writes, reads } = await open(page, { path: "/sales/automation?tab=tags" });
  await expect(page.getByRole("button", { name: "Delete Order not completed" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete VIP" })).toBeVisible();
  await page.getByRole("button", { name: "New tag" }).click();
  await page.getByRole("textbox", { name: /^Name/ }).fill("Call back");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit Call back" })).toBeVisible();
  expect(writes[0].body).toEqual({ name: "Call back", color: "neutral", description: null });
  await page.getByRole("button", { name: /Order not completed: show 2/ }).click();
  await expect(page.getByRole("link", { name: "Sara" })).toBeVisible();
  expect(reads.some((url) => url.pathname.endsWith("/customers") && url.searchParams.get("tag_id") === uuid(1))).toBe(true);
});

test("an automation from a tag: a ready e-mail, then a WhatsApp two days later", async ({ page }) => {
  const { writes } = await open(page, { path: "/sales/automation?tab=tags" });
  await page.getByRole("button", { name: "Automate Order not completed" }).click();
  await page.getByRole("button", { name: /e-mail after 2 days/ }).click();
  const dialog = page.locator(".ma-modal");
  await expect(dialog.getByLabel(/^Subject/)).toHaveValue("Your order is waiting");
  await dialog.getByRole("button", { name: "Add a step" }).click();
  await choose(page, dialog, "Then", "Send a WhatsApp");
  await choose(page, dialog, "Approved WhatsApp template", /unpaid_reminder/);
  await choose(page, dialog, "Variable {{1}}", /First name/);
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".ma-modal")).toHaveCount(0);
  const body = writes[0].body as { trigger_kind: string; trigger_id: string; steps: Record<string, unknown>[] };
  expect(writes[0].path).toBe("admin/sales-flow/workflows");
  expect([body.trigger_kind, body.trigger_id]).toEqual(["tag", uuid(1)]);
  expect(body.steps.map((step) => [step.wait_hours, step.action])).toEqual([[48, "email"], [48, "whatsapp"]]);
  expect(body.steps[1]).toMatchObject({ template_name: "unpaid_reminder", language: "ar", values: { "1": { field: "name" } } });
});

test("turning on asks who it is for; a running one can't be edited", async ({ page }) => {
  const { writes } = await open(page, { path: "/sales/automation?tab=workflows", flows: [{ name: "Reminder", results: { customers: 1, running: 0, written: 1, bought: 1 } }] });
  await page.getByRole("button", { name: "Turn on" }).click();
  const dialog = page.locator(".ma-modal");
  await expect(dialog.getByLabel("Only who gets the tag from now on")).toBeChecked();
  await dialog.getByLabel("Also the 2 who have it now").check();
  await dialog.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("button", { name: "Turn off" })).toBeVisible();
  expect(writes[0].body).toEqual({ status: "active", revision: 1, everyone: true });
  await page.getByRole("button", { name: "View" }).click();
  await expect(dialog.getByText(/Turn it off first/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).last().click();
  await page.getByRole("button", { name: "Customers", exact: true }).click();
  await expect(dialog.getByText("Bought")).toBeVisible();
});

test("an unfinished automation can't be turned on", async ({ page }) => {
  await open(page, { path: "/sales/automation?tab=workflows", flows: [{ name: "Empty", steps: [], problems: ["Add at least one step."] }] });
  await expect(page.getByText("Add at least one step.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn on" })).toBeDisabled();
});

test("orders staff who only read see the board but change nothing", async ({ page }) => {
  await open(page, { scopes: ["admin:orders:read"] });
  await expect(page.getByText("Sara", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Move to")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stages" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Automations" }).click();
  await expect(page.getByRole("button", { name: "New automation" })).toHaveCount(0);
});
