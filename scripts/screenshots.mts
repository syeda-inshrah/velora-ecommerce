import { chromium, type Page } from "@playwright/test";
import fs from "node:fs";

// Captures the running preview. Set ADMIN_EMAIL and ADMIN_PASSWORD to include the admin pages.
const base = process.env.BASE_URL ?? "http://localhost:3500";
const out = "docs/screenshots";
const browser = await chromium.launch();

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
// Visible pictures only: lazy ones inside closed drawers never load, so waiting on them would hang.
  await page
    .waitForFunction(() => [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return i.checkVisibility() && r.width > 0 && r.top < innerHeight && r.bottom > 0; }).every((i) => i.complete), undefined, { timeout: 20_000 })
    .catch(() => console.warn(`Some pictures were still loading on ${page.url()}`));
  await page.waitForTimeout(700);
}
fs.mkdirSync(out, { recursive: true });
for (const [name, viewport] of [["desktop", { width: 1440, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: name === "phone" ? 2 : 1 });
  const snap = async (n: string) => { await settle(page); await page.screenshot({ path: `${out}/${name}-${n}.png` }); };
  await page.goto(base);
  await snap("home-morning");
  for (const [n, p] of [["noon", 0.45], ["afternoon", 0.68], ["night", 0.97]] as const) {
    await page.evaluate((k) => { const d = document.querySelector<HTMLElement>(".day")!; scrollTo(0, (d.offsetHeight - innerHeight) * k); }, p);
    await snap(`home-${n}`);
  }
  for (const [n, sel] of [["categories", ".index"], ["curated", ".curated"], ["ask", ".ask"]] as const) {
    await page.evaluate((s) => document.querySelector(s)!.scrollIntoView(), sel);
    await snap(n);
  }
  await page.goto(`${base}/shop`); await snap("shop");
  await page.goto(`${base}/products/passage-travel-organizer`); await snap("product");
  await page.getByRole("button", { name: "Ask Velora" }).last().click();
  await page.getByRole("button", { name: "Find a gift under $60" }).click();
  await page.getByTestId("chat-product").first().waitFor();
  await snap("chat");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add to cart", exact: true }).click();
  await page.getByTestId("subtotal").first().waitFor();
  await snap("cart");
  await page.goto(`${base}/checkout`); await snap("checkout");
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    await page.goto(`${base}/admin/login`); await snap("admin-login");
    await page.getByLabel("Email").fill(process.env.ADMIN_EMAIL);
    await page.getByLabel("Password").fill(process.env.ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByRole("heading", { name: "Overview" }).waitFor();
    for (const n of ["", "orders", "products", "assistant", "outbox"]) { await page.goto(`${base}/admin/${n}`); await snap(`admin-${n || "overview"}`); }
  }
  await page.close();
}
await browser.close();
