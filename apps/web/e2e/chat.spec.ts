import { test, expect } from "@playwright/test";
import { BASE } from "../../../playwright.config";
import { makePlan, joinAs } from "./helpers";
test("Hover, guest and chat", async ({ browser }) => {
  for (const width of [1200, 390, 320, 820]) {
    const page = await browser.newPage({
      viewport: { width, height: 920 },
      colorScheme: width === 390 ? "dark" : "light",
      // The suite poses as an iPhone, which always gets the blue chat.
      userAgent: width === 390 || width === 820 ? undefined : "Mozilla/5.0 (Linux; Android 15) Chrome/140",
    });
    await page.addInitScript(
      (isApple) =>
        Object.defineProperty(navigator, "platform", {
          value: isApple ? "MacIntel" : "Linux armv8l",
        }),
      width === 390 || width === 820,
    );
    await page.goto(BASE);
    await page.locator(".paper").waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (width === 1200) {
      for (const dark of [false, true]) {
        if (dark) await page.getByLabel("Toggle dark mode").click();
        for (const link of await page.locator(".actions .primary").all()) {
          await link.hover();
          await expect(link).toHaveCSS("color", "rgb(255, 255, 255)");
        }
        const c = page.locator(".paper");
        const before = await c.boundingBox();
        await c.hover();
        await page.waitForTimeout(250);
        expect(await c.boundingBox()).toEqual(before);
      }
      await page.getByLabel("Toggle dark mode").click();
    }
    const chat = page.locator(".chatThread");
    await expect(
      page.locator(
        width === 390 || width === 820 ? ".appleChat" : ".greenChat",
      ),
    ).toBeVisible();

    await chat.press("Home");
    const frame = page.locator(".storyFrame");
    const bounds = await frame.boundingBox();
    for (const [i, t] of [
      "Pick a date",
      "What to bring",
      "Carpooling",
    ].entries()) {
      await page.locator(".chatTopics").getByText(t).click();
      await expect(page.locator(".chatTopics button").nth(i)).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(chat).toBeVisible();
      await expect(page.locator(".chatPlan")).toHaveCount(0);
      await page.locator(".nextChat").click();
      await expect(chat).toHaveCount(0);
      await expect(
        page.locator([".dateRow", ".supplyRow", ".carRow"][i]).first(),
      ).toBeVisible();
      expect((await frame.boundingBox())?.height).toBe(bounds?.height);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await page.locator(".nextChat").click();
    }
    await chat.press("End");
    await expect(page.getByRole("button", { name: "Play chat" })).toBeVisible();
    await page.goto(BASE + "/account");
    await expect(page.getByText("Joining as a guest?")).toBeVisible();

    await page.close();
  }
});
test("Account sticker and sorting", async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(BASE + "/account");
  await page.getByLabel("Display name").fill("Sandy");
  await page.getByText("Create free account").click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByText("Customise sticker").click();
  await page.getByRole("button", { name: "mint", exact: true }).click();
  await page.getByLabel("Emoji 🍕").click();
  await page.getByText("Save my sticker").click();
  await expect(page.getByText("Default sticker saved")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.locator(".sticker")).toHaveText("🍕");
  const { slug } = await makePlan();
  await joinAs(page, slug, "Sandy");
  await expect(page.locator(".sticker").first()).toHaveText("🍕");
  await page.locator('button.cell[data-date="2027-01-03"]').click();
  await expect(page.locator(".mf").first()).toContainText("1 free");
  await page.locator(".dayOrder").selectOption("date");
  await expect(page.locator(".mf").first()).toContainText("1 unanswered");
  await page.locator(".dayOrder").selectOption("free");
  await expect(page.locator(".mf").first()).toContainText("1 free");
});

test("The BBQ comparison keeps chat and Time Finder independent", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(BASE);
  const chat = page.locator(".chatThread");
  await chat.scrollIntoViewIfNeeded();
  const step = async (n: number) => {
    for (let i = 0; i < n; i++)
      await page.getByRole("button", { name: "Next message" }).click();
  };
  await expect(chat.locator(".chatMessage")).toHaveCount(1);
  await page.getByRole("button", { name: "Play chat" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Dani is typing" }),
  ).toBeVisible();
  await expect(chat.locator(".fromMe")).toHaveCount(1);
  await page.getByRole("button", { name: "Pause chat" }).click();
  await step(4);
  await expect(chat.locator(".chatPoll")).toContainText("4 of 10 voted");
  await expect(page.locator(".chatInvite")).toHaveCount(0);

  await step(17);
  await expect(page.locator(".chatPin")).toContainText("Jess pinned");
  await expect(page.locator(".chatPlan")).toHaveCount(0);
  await page.getByLabel("Next example").click();
  await expect(chat).toHaveCount(0);
  await expect(page.locator(".storyOutcome")).toContainText("1 of 10");
  for (let i = 0; i < 9; i++) await page.getByLabel("Next update").click();
  await expect(page.locator(".storyOutcome")).toContainText("All 10");
  await page.getByLabel("Next example").click();
  await page.locator(".chatPin").click();
  await expect(page.locator(".pinnedMessage")).toBeInViewport();
  await page.locator(".versusHeading button").last().click();
  await page.getByLabel("Next update").click();
  await expect(page.locator(".supplyRow.claimed")).toHaveCount(2);
  await page.locator(".nextChat").click();
  await page.locator(".chatTopics button").last().click();
  await step(16);
  await expect(chat.locator(".chatMessage").last()).toContainText(
    "bloke holding two bags of ice",
  );
  await page.locator(".nextChat").click();
  await expect(page.locator(".carRow").first()).toContainText("3 seats left");
  await page.locator(".nextChat").click();
  await expect(chat.locator(".chatMessage").last()).toContainText(
    "bloke holding two bags of ice",
  );
});

test("The comparison counts down to the next scene and pauses at the current position", async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE);
  await page.locator(".storyFrame").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const bar = page.locator(".storyProgress progress");
  const progress = () => bar.evaluate(el => (el as HTMLProgressElement).position);
  await expect.poll(progress).toBeGreaterThan(0);
  await page.getByLabel("Pause chat").click();
  const paused = await progress();
  await page.clock.fastForward(5000);
  expect(await progress()).toEqual(paused);
  await page.locator(".nextChat").click();
  await expect(bar).toHaveAccessibleName("Pick a date · Time Finder");
  await expect(page.locator(".storyProgress")).toContainText("What to bring");
  await page.getByLabel("Play Time Finder").click();
  await page.clock.runFor(13200);
  await expect(bar).toHaveAccessibleName("What to bring · Group chat");
  await expect(page.locator(".storyProgress")).toContainText("Time Finder");
});

test("The homepage rolls over at local midnight and keeps the BBQ in the future", async ({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const now = await page.evaluate(()=>new Date(2027, 11, 31, 23, 59, 57).getTime());
  await page.clock.install({time:now});
  await page.goto(BASE);
  const first = page.locator(".miniGrid>div").first();
  await expect(first).toHaveAttribute("data-date","2028-01-01");
  await page.clock.fastForward(5000);
  await expect(page.locator(".paperTitle")).toContainText("Jan 2028");
  await expect(first).toHaveAttribute("data-date","2028-01-08");
  await expect(page.locator(".miniGrid>div")).toHaveCount(8);
  await expect(page.locator(".friendLegend")).toHaveCount(0);
  await page.locator(".nextChat").click();
  await expect(page.locator(".dateRow").first()).toContainText("8 Jan");
});
