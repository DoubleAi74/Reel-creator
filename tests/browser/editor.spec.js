import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";

const fixture = (name) => path.resolve("tests/fixtures", name);

test.beforeEach(async ({ context }) => {
  // Browser smoke must not load external embeds, analytics or paid services.
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return ["http:", "https:"].includes(url.protocol) && url.hostname !== "127.0.0.1"
      ? route.abort() : route.continue();
  });
});

async function importLesson(page) {
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await page.getByRole("button", { name: "Import JSON", exact: true }).click();
  await page.getByLabel("Project JSON", { exact: true }).fill(await readFile(fixture("lesson.json"), "utf8"));
  await page.getByRole("button", { name: "Import project", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fixture lesson", exact: true, includeHidden: true })).toHaveText("Fixture lesson");
}

test("loads the bundled sample through the real upload endpoint", async ({ page, isMobile }) => {
  // Keep this transport smoke small and avoid copying the bundled song into CI artefacts.
  await page.route("**/samples/*.mp3", (route) => route.fulfill({ path: fixture("repeated-phrase.mp3"), contentType: "audio/mpeg" }));
  await page.goto("/");
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  const upload = page.waitForResponse((response) => response.url().endsWith("/api/upload") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Load sample", exact: true }).click();
  expect((await upload).status()).toBe(200);
  expect((await page.context().cookies()).find((cookie) => cookie.name === "reel-creator-session"))
    .toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  await expect(page.getByText("Sample project loaded. The demo track and lyrics are ready.")).toBeVisible();
  if (isMobile) await page.getByRole("tab", { name: "Words", exact: true }).click();
  await expect(page.locator(".word-button").first()).toBeVisible();
});

test("imports and edits a lesson, selects words, and recovers uploaded audio after reload", async ({ page, isMobile }) => {
  await page.goto("/");
  await importLesson(page);
  const uploaded = page.waitForResponse((response) => response.url().endsWith("/api/upload") && response.request().method() === "POST");
  await page.locator('input[type="file"][accept=".mp3,audio/mpeg"]').setInputFiles(fixture("mandarin.mp3"));
  const response = await uploaded;
  expect(response.status()).toBe(200);
  const asset = await response.json();
  if (isMobile) await page.getByRole("tab", { name: "Words", exact: true }).click();
  await expect.poll(async () =>
    page.locator(".word-english").evaluateAll((labels) =>
      labels.flatMap((label) =>
        label.scrollWidth > label.clientWidth + 1 ||
        label.scrollHeight > label.clientHeight + 1
          ? [{
              clientHeight: label.clientHeight,
              clientWidth: label.clientWidth,
              scrollHeight: label.scrollHeight,
              scrollWidth: label.scrollWidth,
              text: label.textContent,
            }]
          : [],
      ),
    ),
  ).toEqual([]);
  const word = page.getByRole("button", { name: "今天, today", exact: true });
  await word.click();
  await expect(word).toHaveClass(/is-selected/);
  await expect(page.locator(".word-button.is-selected")).toHaveCount(1);

  await page.getByRole("tab", { name: "Lyrics", exact: true }).click();
  await page.locator(".timing-row").first().click();
  await page.getByRole("button", { name: "Edit line text", exact: true }).first().click();
  await page.getByRole("textbox", { name: "Translation", exact: true }).fill("Today's weather is lovely");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("reel-creator:autosave:v1"))).toContain("Today's weather is lovely");
  // Delete the local audio cache to exercise server/cookie recovery, not just IndexedDB.
  await page.evaluate(async () => {
    for (const database of await indexedDB.databases()) {
      await new Promise((resolve, reject) => {
        const request = indexedDB.deleteDatabase(database.name);
        request.onsuccess = resolve;
        request.onerror = reject;
        request.onblocked = resolve;
      });
    }
  });
  const recovered = page.waitForResponse((r) => r.url().endsWith(`/api/assets/${asset.assetId}`));
  await page.reload();
  expect((await recovered).status()).toBe(200);
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await expect(page.locator(".track-status")).toContainText("mandarin.mp3");
  await expect(page.locator(".track-status")).toContainText("ready");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("tab", { name: "Lyrics", exact: true }).click();
  await page.locator(".timing-row").first().click();
  await page.getByRole("button", { name: "Edit line text", exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Translation", exact: true })).toHaveValue("Today's weather is lovely");
});

test("rejects malformed audio without replacing the project", async ({ page }) => {
  await page.goto("/");
  await importLesson(page);
  const upload = page.waitForResponse((response) => response.url().endsWith("/api/upload") && response.request().method() === "POST");
  await page.locator('input[type="file"][accept=".mp3,audio/mpeg"]').setInputFiles(fixture("malformed.mp3"));
  expect((await upload).status()).toBe(400);
  await expect(page.getByRole("heading", { name: "Fixture lesson", exact: true, includeHidden: true })).toHaveText("Fixture lesson");
});
