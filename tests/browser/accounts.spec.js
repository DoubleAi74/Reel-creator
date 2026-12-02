import path from "node:path";
import { readFile } from "node:fs/promises";
import { encode } from "next-auth/jwt";
import { expect, test } from "@playwright/test";
import { AUTH_TEST_SECRET, AUTH_TEST_USERS } from "../fixtures/auth-sessions.mjs";

const cookieName = "authjs.session-token";
const fixture = (name) => path.resolve("tests/fixtures", name);
test.beforeEach(async ({ context }) => {
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return ["http:", "https:"].includes(url.protocol) && url.hostname !== "127.0.0.1" ? route.abort() : route.continue();
  });
});
async function addIdentity(context, user, baseURL) {
  const token = await encode({ token: { ...user, sub: user.userId }, secret: AUTH_TEST_SECRET, salt: cookieName, maxAge: 3600 });
  await context.addCookies([{ name: cookieName, value: token, url: baseURL, httpOnly: true, sameSite: "Lax" }]);
  return token;
}

test("guests can play the local sample without gaining upload access", async ({ page, request }) => {
  await page.route("**/samples/*.mp3", (route) => route.fulfill({ path: fixture("repeated-phrase.mp3"), contentType: "audio/mpeg" }));
  let uploads = 0;
  page.on("request", (request) => { if (request.url().endsWith("/api/upload") && request.method() === "POST") uploads += 1; });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create account", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await page.getByRole("button", { name: "Load sample", exact: true }).click();
  await expect(page.getByText("Sample ready. Sign in to upload, process or save your own audio.")).toBeVisible();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  expect(uploads).toBe(0);
  expect((await request.post("/api/upload", { data: {} })).status()).toBe(401);
});

test("renders Google sign-in and keeps signup on the same managed flow", async ({ page }) => {
  await page.goto("/sign-up");
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByText("Cross Lang does not store your password.", { exact: false })).toBeVisible();
});

test("demo top-ups are idempotent and isolated to the signed-in account", async ({ browser, baseURL, request }) => {
  const owner = await browser.newContext({ baseURL });
  const other = await browser.newContext({ baseURL });
  try {
    await addIdentity(owner, AUTH_TEST_USERS.publisher, baseURL);
    await addIdentity(other, AUTH_TEST_USERS.reader, baseURL);

    expect((await request.get("/api/credits/balance")).status()).toBe(401);
    await expect((await owner.request.get("/api/credits/balance")).json()).resolves.toMatchObject({
      balanceMinor: 0,
      dummyPayments: true,
      enabled: true,
    });

    const requestId = "11111111-1111-4111-8111-111111111111";
    const first = await owner.request.post("/api/credits/dummy-topup", { data: { requestId } });
    const replay = await owner.request.post("/api/credits/dummy-topup", { data: { requestId } });
    expect(first.status()).toBe(200);
    await expect(first.json()).resolves.toMatchObject({ applied: true, balanceMinor: 500, dummy: true });
    await expect(replay.json()).resolves.toMatchObject({ applied: false, balanceMinor: 500, dummy: true });
    await expect((await other.request.get("/api/credits/balance")).json()).resolves.toMatchObject({ balanceMinor: 0 });

    const page = await owner.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Credits and add money" }).click();
    await expect(page.getByRole("dialog", { name: "Credits" })).toContainText("£5.00");
    await expect(page.getByText("Demo only — no payment is taken.")).toBeVisible();
    await page.getByRole("button", { name: "Add £5 demo credit" }).click();
    await expect(page.getByText("Added £5.00 demo credit. No payment was taken.")).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Credits" })).toContainText("£10.00");
    await expect((await other.request.get("/api/credits/balance")).json()).resolves.toMatchObject({ balanceMinor: 0 });
  } finally { await owner.close(); await other.close(); }
});

test("real JWT cookies isolate accounts, recover another device and invalidate copied tokens", async ({ browser, baseURL }) => {
  const alice = await browser.newContext({ baseURL });
  const aliceSecond = await browser.newContext({ baseURL });
  const bob = await browser.newContext({ baseURL });
  try {
    const aliceToken = await addIdentity(alice, AUTH_TEST_USERS.alice, baseURL);
    await addIdentity(aliceSecond, AUTH_TEST_USERS.aliceSecond, baseURL);
    const bobToken = await addIdentity(bob, AUTH_TEST_USERS.bob, baseURL);
    expect((await (await alice.request.get("/api/account")).json()).profile.userId).toBe(AUTH_TEST_USERS.alice.userId);
    const upload = await alice.request.post("/api/upload", { multipart: { kind: "audio", file: { name: "original.mp3", mimeType: "audio/mpeg", buffer: await (await import("node:fs/promises")).readFile(fixture("repeated-phrase.mp3")) } } });
    expect(upload.status()).toBe(200);
    const { assetId } = await upload.json();
    expect((await bob.request.get(`/api/assets/${assetId}`)).status()).toBe(404);
    expect((await aliceSecond.request.get(`/api/assets/${assetId}`)).status()).toBe(200);
    const page = await alice.newPage();
    await page.goto("/account");
    await page.getByLabel("Study language", { exact: true }).selectOption("zh");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status")).toHaveText("Language preferences saved.");
    expect((await (await aliceSecond.request.get("/api/account")).json()).profile.studyLanguage).toBe("zh");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    const replay = await alice.request.get(`/api/assets/${assetId}`, { headers: { cookie: `${cookieName}=${aliceToken}` } });
    expect(replay.status()).toBe(404);
    expect((await aliceSecond.request.get(`/api/assets/${assetId}`)).status()).toBe(200);
    const bobPage = await bob.newPage();
    await bobPage.goto("/account");
    await bobPage.getByLabel("Type DELETE to confirm").fill("DELETE");
    await bobPage.getByRole("button", { name: "Delete account", exact: true }).click();
    await expect(bobPage.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
    expect((await bob.request.get("/api/account", { headers: { cookie: `${cookieName}=${bobToken}` } })).status()).toBe(401);
    expect((await aliceSecond.request.get("/api/account")).status()).toBe(200);
  } finally { await alice.close(); await aliceSecond.close(); await bob.close(); }
});


test("named saves stay private until the owner publishes, and unpublish removes public access", async ({ browser, baseURL }) => {
  const owner = await browser.newContext({ baseURL });
  const other = await browser.newContext({ baseURL });
  const guest = await browser.newContext({ baseURL });
  try {
    await addIdentity(owner, AUTH_TEST_USERS.publisher, baseURL);
    await addIdentity(other, AUTH_TEST_USERS.reader, baseURL);
    const page = await owner.newPage();
    await page.goto("/");
    await page.getByRole("tab", { name: "Audio", exact: true }).click();
    await page.getByRole("button", { name: "Import JSON", exact: true }).click();
    await page.getByLabel("Project JSON", { exact: true }).fill(await readFile(fixture("lesson.json"), "utf8"));
    await page.getByRole("button", { name: "Import project", exact: true }).click();
    const uploaded = page.waitForResponse((response) => response.url().endsWith("/api/upload") && response.request().method() === "POST");
    await page.locator('input[type="file"][accept=".mp3,audio/mpeg"]').setInputFiles(fixture("mandarin.mp3"));
    expect((await uploaded).status()).toBe(200);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Save lesson" });
    await expect(dialog.getByText("New lessons are saved privately.", { exact: false })).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Reference only — no audio copy" })).toBeChecked();
    await expect(dialog.getByRole("radio", { name: "Store an audio copy" })).toBeVisible();
    await dialog.getByRole("textbox").fill("Private browser lesson");
    const saved = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/generations") && response.request().method() === "POST");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    const savedResponse = await saved;
    expect(savedResponse.status()).toBe(201);
    const { generation } = await savedResponse.json();
    expect(generation.visibility).toBe("private");
    const endpoint = `/api/dashboard/generations/${generation.id}`;
    expect((await guest.request.get(endpoint)).status()).toBe(404);
    expect((await other.request.get(endpoint)).status()).toBe(404);
    await page.goto("/dashboard");
    const card = page.getByRole("article", { name: "Lesson: Private browser lesson", exact: true });
    await expect(card.getByTestId("lesson-visibility")).toHaveText("Private · Your lesson");
    await expect(card.getByText("Reference-only lesson.", { exact: false })).toBeVisible();
    page.once("dialog", (confirmation) => confirmation.dismiss());
    await card.getByRole("button", { name: "Publish", exact: true }).click();
    expect((await guest.request.get(endpoint)).status()).toBe(404);
    page.once("dialog", async (confirmation) => {
      expect(confirmation.message()).toContain("stored audio");
      await confirmation.accept();
    });
    await card.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(card.getByTestId("lesson-visibility")).toHaveText("Public · Your lesson");
    await expect(card.getByRole("link", { name: "Open shared lesson" })).toHaveAttribute("href", `/?generation=${generation.id}`);
    const publicRead = await guest.request.get(endpoint);
    expect(publicRead.status()).toBe(200); expect(publicRead.headers()["cache-control"]).toBe("private, no-store");
    const otherPage = await other.newPage();
    await otherPage.goto("/dashboard");
    const otherCard = otherPage.getByRole("article", { name: "Lesson: Private browser lesson", exact: true });
    await expect(otherCard.getByTestId("lesson-visibility")).toHaveText("Public");
    await expect(otherCard.getByRole("button", { name: "Unpublish" })).toHaveCount(0);
    expect((await other.request.patch(endpoint, { data: { visibility: "private" } })).status()).toBe(404);
    await card.getByRole("button", { name: "Unpublish", exact: true }).click();
    await expect(card.getByTestId("lesson-visibility")).toHaveText("Private · Your lesson");
    await expect(card.getByRole("link", { name: "Open shared lesson" })).toHaveCount(0);
    expect((await guest.request.get(endpoint)).status()).toBe(404);
    expect((await guest.request.get("/api/dashboard/state")).headers()["cache-control"]).toBe("private, no-store");
    await otherPage.reload(); await expect(otherPage.getByRole("article", { name: "Lesson: Private browser lesson", exact: true })).toHaveCount(0);
    // Exercise the title/visibility race through the real server, with real JWTs.
    await owner.request.patch(endpoint, { data: { visibility: "public" } });
    const updates = await Promise.all([
      owner.request.patch(endpoint, { data: { visibility: "private" } }),
      owner.request.patch(endpoint, { data: { title: "Renamed private lesson" } }),
    ]);
    for (const response of updates) expect(response.status()).toBe(200);
    expect((await guest.request.get(endpoint)).status()).toBe(404);
    expect((await (await owner.request.get(endpoint)).json()).generation).toMatchObject({ title: "Renamed private lesson", visibility: "private" });
    await page.reload();
    const renamed = page.getByRole("article", { name: "Lesson: Renamed private lesson", exact: true });
    await expect(renamed.getByTestId("lesson-visibility")).toHaveText("Private · Your lesson");
  } finally { await owner.close(); await other.close(); await guest.close(); }
});
