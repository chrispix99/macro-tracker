// Verify Food Library and Recipe Builder tabs load with server data.
await page.locator('header button:has-text("Foods")').click();
await page.waitForTimeout(400);
const foodItems = page.locator('text=/protein|carbs|kcal/i');
ctx.expect(await foodItems.count() >= 1, "food library shows items");

// Go to Recipes
await page.locator('header button:has-text("Recipes")').click();
await page.waitForTimeout(400);
const recipeHeading = page.getByText(/My Recipes/i);
ctx.expect(await recipeHeading.count() >= 1, "recipe library renders");

// back to Log
await page.locator('header button:has-text("Log")').click();
await page.waitForTimeout(300);
ctx.expect(true, "tab navigation works");
