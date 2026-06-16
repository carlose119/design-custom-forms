import { chromium } from "@playwright/test";

const browser = await chromium.launch();
const page = await browser.newPage();

const results = {};

page.on("request", (req) => {
  if (req.url().includes("/auth/login") || req.url().includes("/auth/register")) {
    results[req.url()] = req.method();
  }
});
page.on("console", (msg) => console.log("CONSOLE:", msg.type(), msg.text()));
page.on("pageerror", (err) => console.log("PAGEERROR:", err.message));
page.on("requestfailed", (req) => console.log("REQUESTFAILED:", req.url(), req.failure()?.errorText));

await page.goto("http://localhost:3000/login");
await page.fill("#email", "demo@forms.test");
await page.fill("#password", "Demo12345");
const loginNavBefore = page.url();
await page.click('button[type="submit"]');
await page.waitForTimeout(1500);
const loginNavAfter = page.url();

await page.goto("http://localhost:3000/register");
await page.fill("#email", `verify-${Date.now()}@example.com`);
await page.fill("#password", "Password123");
await page.click('button[type="submit"]');
await page.waitForTimeout(1500);
const registerNavAfter = page.url();

console.log("CAPTURED_REQUESTS:", JSON.stringify(results, null, 2));
console.log("LOGIN_URL_BEFORE:", loginNavBefore);
console.log("LOGIN_URL_AFTER:", loginNavAfter);
console.log("REGISTER_URL_AFTER:", registerNavAfter);

await browser.close();
