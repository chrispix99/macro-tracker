// Open Snap Meal, verify camera UI and manual fallback
await page.getByRole("button", { name: /Snap Meal/i }).click();
await page.getByText("Log a plate in").waitFor({ timeout: 5000 });
ctx.expect(await page.getByText("Open camera").count() >= 1, "camera open button visible");
ctx.expect(await page.getByText("Upload photo instead").count() >= 1, "upload fallback visible");
// Close sheet
await page.getByRole("button", { name: "Close" }).click();
ctx.expect(await page.getByRole("button", { name: /Snap Meal/i }).count() >= 1, "back to main screen");
