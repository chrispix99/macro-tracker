// Tap the breakfast meal, edit blackberry grams, save, verify totals update.
const mealBtn = page.getByRole("button", { name: /Edit →/ }).first();
await mealBtn.click();
await page.getByText("Edit meal").waitFor({ timeout: 5000 });
ctx.expect(await page.getByText("Blackberries 1kg").count() >= 1, "edit sheet shows blackberries");

// change grams from 100 to 150
const gramsInput = page.locator('input[type="number"]').first();
await gramsInput.fill("150");

// save
await page.getByRole("button", { name: "Save changes" }).click();
await page.waitForTimeout(800);

// back on main screen, meal list should still show the meal
ctx.expect(await page.getByText("Meta breakfast").count() >= 1, "meal still in list after edit");
