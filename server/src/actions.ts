import { defineAction, z, type ActionsModule, InferenceSchemaError } from "@hatch/space-sdk";
import { eq, desc, sql, like, or } from "drizzle-orm";
import * as schema from "./schema";

const AnalyzeItem = z.object({
  food_name: z.string(),
  grams_estimated: z.number().positive(),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
  calories: z.number().min(0),
  confidence: z.enum(["high", "medium", "low"]),
  carb_flag: z.enum(["low", "medium", "high"]).optional(),
  notes: z.string().optional(),
});

const LogFoodItem = z.object({
  name: z.string().min(1),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
  calories: z.number().min(0),
  grams: z.number().positive().optional(),
});

function todayLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}
function timeLocal(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

const FoodInput = z.object({
  name: z.string().min(1),
  brand: z.string().optional(),
  calories: z.number().min(0),
  protein: z.number().min(0),
  carbs: z.number().min(0),
  fat: z.number().min(0),
  basis: z.enum(["per_100g", "per_serving"]).default("per_100g"),
  defaultGrams: z.number().positive().default(100),
});

const RecipeIngredientInput = z.object({
  foodId: z.number().int().positive(),
  portionGrams: z.number().positive(),
  sortOrder: z.number().int().min(0).default(0),
});

export const Actions = {
  analyzeMealPhoto: defineAction({
    request: z.object({
      imageBase64: z.string().min(1),
      mimeType: z.enum(["image/jpeg", "image/png"]).default("image/jpeg"),
      renaMode: z.boolean().default(false),
    }),
    response: z.object({
      items: z.array(AnalyzeItem),
      coaching_hint: z.string().optional(),
    }),
    async handler(ctx, args) {
      const stripPrefix = args.imageBase64.replace(/^data:image\/\w+;base64,/, "");
      try {
        const result = await ctx.inference.complete(
          args.renaMode
            ? `You are Rena, a protein-first macro coach for a diabetic user (type 2, needs tight carb awareness). Analyze this meal photo.

Identify each distinct food item visible on the plate. Estimate portion weight in grams using visual cues (plate size ~25cm for scale, utensils, hand references).

For each item, provide accurate macros:
- protein_g, carbs_g, fat_g, calories
- Be conservative on protein – undershoot rather than overshoot if uncertain
- Flag carb_flag: "high" if >25g carbs per serving, "medium" 10-25g, "low" <10g
- confidence: how sure you are from the photo alone

Prioritize protein accuracy. Diabetic context: highlight carb-heavy items.

Return 1-6 items max. Skip tiny condiments <15 kcal unless significant for carbs.
`
            : `Analyze this meal photo for macro tracking. Identify each distinct food item, estimate portion weight in grams, and provide protein / carbs / fat / calories.

Be accurate on protein – protein-first tracking. Confidence reflects visual certainty.

Return 1-6 items.`,
          {
            schema: z.object({
              items: z.array(AnalyzeItem).min(1).max(8),
              coaching_hint: z.string().optional(),
            }),
            images: [{ dataBase64: stripPrefix, mimeType: args.mimeType }],
          }
        );
        return result;
      } catch (e) {
        if (InferenceSchemaError.is(e)) {
          throw new Error("AI analysis failed validation – try again with a clearer photo");
        }
        throw e;
      }
    },
  }),

  logMeal: defineAction({
    request: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      items: z.array(LogFoodItem).min(1),
      note: z.string().optional(),
    }),
    response: z.object({
      mealId: z.number(),
      date: z.string(),
      time: z.string(),
      totals: z.object({
        protein: z.number(),
        carbs: z.number(),
        fat: z.number(),
        calories: z.number(),
      }),
      remaining: z.object({
        protein: z.number(),
        carbs: z.number(),
        fat: z.number(),
        calories: z.number(),
      }),
      targets: z.object({
        protein: z.number(),
        carbs: z.number(),
        fat: z.number(),
        calories: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const date = args.date ?? todayLocal();
      const time = args.time ?? timeLocal();

      const [meal] = await db.insert(schema.meals).values({ date, time, note: args.note ?? null }).returning();
      if (!meal) throw new Error("failed to create meal");

      await db.insert(schema.mealFoods).values(
        args.items.map(i => ({
          mealId: meal.id,
          name: i.name,
          grams: i.grams ?? 100,
          protein: i.protein_g,
          carbs: i.carbs_g,
          fat: i.fat_g,
          calories: Math.round(i.calories),
        }))
      );

      // daily totals
      const rows = await db
        .select({
          protein: sql<number>`coalesce(sum(${schema.mealFoods.protein}), 0)`,
          carbs: sql<number>`coalesce(sum(${schema.mealFoods.carbs}), 0)`,
          fat: sql<number>`coalesce(sum(${schema.mealFoods.fat}), 0)`,
          calories: sql<number>`coalesce(sum(${schema.mealFoods.calories}), 0)`,
        })
        .from(schema.mealFoods)
        .innerJoin(schema.meals, eq(schema.mealFoods.mealId, schema.meals.id))
        .where(eq(schema.meals.date, date));

      const totals = rows[0] ?? { protein: 0, carbs: 0, fat: 0, calories: 0 };

      const [tgt] = await db.select().from(schema.targets).orderBy(desc(schema.targets.updatedAt)).limit(1);
      const targets = tgt ? { protein: tgt.protein, carbs: tgt.carbs, fat: tgt.fat, calories: tgt.calories }
        : { protein: 180, carbs: 220, fat: 70, calories: 2200 };

      ctx.invalidateQueries();

      return {
        mealId: meal.id,
        date,
        time,
        totals: {
          protein: Number(totals.protein),
          carbs: Number(totals.carbs),
          fat: Number(totals.fat),
          calories: Number(totals.calories),
        },
        remaining: {
          protein: Math.max(0, targets.protein - Number(totals.protein)),
          carbs: Math.max(0, targets.carbs - Number(totals.carbs)),
          fat: Math.max(0, targets.fat - Number(totals.fat)),
          calories: Math.max(0, targets.calories - Number(totals.calories)),
        },
        targets,
      };
    },
  }),

  listMeals: defineAction({
    request: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      limit: z.number().int().positive().max(200).default(50),
    }),
    response: z.object({
      meals: z.array(z.object({
        id: z.number(),
        date: z.string(),
        time: z.string(),
        note: z.string().nullable(),
        foods: z.array(z.object({
          name: z.string(),
          grams: z.number(),
          protein: z.number(),
          carbs: z.number(),
          fat: z.number(),
          calories: z.number(),
        })),
      })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const mealRows = await db.select()
        .from(schema.meals)
        .where(args.date ? eq(schema.meals.date, args.date) : undefined)
        .orderBy(desc(schema.meals.id))
        .limit(args.limit);

      const mealIds = mealRows.map(m => m.id);
      const foodRows = mealIds.length
        ? await db.select().from(schema.mealFoods).where(sql`${schema.mealFoods.mealId} IN ${mealIds}`)
        : [];

      const foodsByMeal = new Map<number, typeof foodRows>();
      for (const f of foodRows) {
        const arr = foodsByMeal.get(f.mealId) ?? [];
        arr.push(f);
        foodsByMeal.set(f.mealId, arr);
      }

      return {
        meals: mealRows.map(m => ({
          id: m.id,
          date: m.date,
          time: m.time,
          note: m.note,
          foods: (foodsByMeal.get(m.id) ?? []).map(f => ({
            name: f.name,
            grams: f.grams,
            protein: f.protein,
            carbs: f.carbs,
            fat: f.fat,
            calories: f.calories,
          })),
        })),
      };
    },
  }),

  getDailyTotals: defineAction({
    request: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    response: z.object({
      date: z.string(),
      totals: z.object({ protein: z.number(), carbs: z.number(), fat: z.number(), calories: z.number() }),
      targets: z.object({ protein: z.number(), carbs: z.number(), fat: z.number(), calories: z.number() }),
      remaining: z.object({ protein: z.number(), carbs: z.number(), fat: z.number(), calories: z.number() }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({
          protein: sql<number>`coalesce(sum(${schema.mealFoods.protein}), 0)`,
          carbs: sql<number>`coalesce(sum(${schema.mealFoods.carbs}), 0)`,
          fat: sql<number>`coalesce(sum(${schema.mealFoods.fat}), 0)`,
          calories: sql<number>`coalesce(sum(${schema.mealFoods.calories}), 0)`,
        })
        .from(schema.mealFoods)
        .innerJoin(schema.meals, eq(schema.mealFoods.mealId, schema.meals.id))
        .where(eq(schema.meals.date, args.date));

      const totals = rows[0] ?? { protein: 0, carbs: 0, fat: 0, calories: 0 };
      const [tgt] = await db.select().from(schema.targets).orderBy(desc(schema.targets.updatedAt)).limit(1);
      const targets = tgt ? { protein: tgt.protein, carbs: tgt.carbs, fat: tgt.fat, calories: tgt.calories }
        : { protein: 180, carbs: 220, fat: 70, calories: 2200 };

      return {
        date: args.date,
        totals: {
          protein: Number(totals.protein),
          carbs: Number(totals.carbs),
          fat: Number(totals.fat),
          calories: Number(totals.calories),
        },
        targets,
        remaining: {
          protein: Math.max(0, targets.protein - Number(totals.protein)),
          carbs: Math.max(0, targets.carbs - Number(totals.carbs)),
          fat: Math.max(0, targets.fat - Number(totals.fat)),
          calories: Math.max(0, targets.calories - Number(totals.calories)),
        },
      };
    },
  }),

  updateMeal: defineAction({
    request: z.object({
      mealId: z.number().int().positive(),
      items: z.array(LogFoodItem).min(1),
      note: z.string().optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      mealId: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select().from(schema.meals).where(eq(schema.meals.id, args.mealId));
      if (!existing) throw new Error("meal not found");

      await db.update(schema.meals)
        .set({
          note: args.note !== undefined ? (args.note || null) : existing.note,
          date: args.date ?? existing.date,
          time: args.time ?? existing.time,
          updatedAt: new Date(),
        })
        .where(eq(schema.meals.id, args.mealId));

      // Overwrite meal_foods – simple audit trail
      await db.delete(schema.mealFoods).where(eq(schema.mealFoods.mealId, args.mealId));
      await db.insert(schema.mealFoods).values(
        args.items.map(i => ({
          mealId: args.mealId,
          name: i.name,
          grams: i.grams ?? 100,
          protein: i.protein_g,
          carbs: i.carbs_g,
          fat: i.fat_g,
          calories: Math.round(i.calories),
        }))
      );

      ctx.invalidateQueries();
      return { ok: true, mealId: args.mealId };
    },
  }),

  deleteMeal: defineAction({
    request: z.object({ mealId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.meals).where(eq(schema.meals.id, args.mealId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---- Foods ----

  listFoods: defineAction({
    request: z.object({
      query: z.string().optional(),
      limit: z.number().int().positive().max(200).default(100),
    }),
    response: z.object({
      foods: z.array(z.object({
        id: z.number(),
        name: z.string(),
        brand: z.string().nullable(),
        calories: z.number(),
        protein: z.number(),
        carbs: z.number(),
        fat: z.number(),
        basis: z.enum(["per_100g", "per_serving"]),
        defaultGrams: z.number(),
        isCustom: z.boolean(),
      })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const q = args.query?.trim();
      const rows = await db.select()
        .from(schema.foods)
        .where(q ? or(
          like(schema.foods.name, `%${q}%`),
          like(schema.foods.brand, `%${q}%`)
        ) : undefined)
        .orderBy(desc(schema.foods.createdAt))
        .limit(args.limit);
      return {
        foods: rows.map(f => ({
          id: f.id,
          name: f.name,
          brand: f.brand,
          calories: f.calories,
          protein: f.protein,
          carbs: f.carbs,
          fat: f.fat,
          basis: f.basis as "per_100g" | "per_serving",
          defaultGrams: f.defaultGrams,
          isCustom: !!f.isCustom,
        })),
      };
    },
  }),

  addFood: defineAction({
    request: FoodInput,
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.insert(schema.foods).values({
        name: args.name,
        brand: args.brand ?? null,
        calories: args.calories,
        protein: args.protein,
        carbs: args.carbs,
        fat: args.fat,
        basis: args.basis,
        defaultGrams: args.defaultGrams,
        isCustom: true,
      }).returning({ id: schema.foods.id });
      const row = rows[0];
      if (!row) throw new Error("insert failed");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  updateFood: defineAction({
    request: FoodInput.extend({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.update(schema.foods).set({
        name: args.name,
        brand: args.brand ?? null,
        calories: args.calories,
        protein: args.protein,
        carbs: args.carbs,
        fat: args.fat,
        basis: args.basis,
        defaultGrams: args.defaultGrams,
        updatedAt: new Date(),
      }).where(eq(schema.foods.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteFood: defineAction({
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Prevent deleting foods used in recipes
      const inUse = await db.select({ c: sql<number>`count(*)` }).from(schema.recipeIngredients).where(eq(schema.recipeIngredients.foodId, args.id));
      if ((inUse[0]?.c ?? 0) > 0) throw new Error("Food is used in a recipe – remove it from recipes first");
      await db.delete(schema.foods).where(eq(schema.foods.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---- Recipes ----

  listRecipes: defineAction({
    request: z.object({}),
    response: z.object({
      recipes: z.array(z.object({
        id: z.number(),
        name: z.string(),
        note: z.string().nullable(),
        ingredients: z.array(z.object({
          foodId: z.number(),
          foodName: z.string(),
          brand: z.string().nullable(),
          portionGrams: z.number(),
          sortOrder: z.number(),
          protein: z.number(),
          carbs: z.number(),
          fat: z.number(),
          calories: z.number(),
        })),
        totals: z.object({
          protein: z.number(),
          carbs: z.number(),
          fat: z.number(),
          calories: z.number(),
        }),
      })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const recipeRows = await db.select().from(schema.recipes).orderBy(desc(schema.recipes.updatedAt), desc(schema.recipes.id));
      if (recipeRows.length === 0) return { recipes: [] };
      const recipeIds = recipeRows.map(r => r.id);
      const ingRows = await db.select({
        recipeId: schema.recipeIngredients.recipeId,
        portionGrams: schema.recipeIngredients.portionGrams,
        sortOrder: schema.recipeIngredients.sortOrder,
        foodId: schema.foods.id,
        foodName: schema.foods.name,
        brand: schema.foods.brand,
        proteinPer: schema.foods.protein,
        carbsPer: schema.foods.carbs,
        fatPer: schema.foods.fat,
        caloriesPer: schema.foods.calories,
        defaultGrams: schema.foods.defaultGrams,
      })
      .from(schema.recipeIngredients)
      .innerJoin(schema.foods, eq(schema.recipeIngredients.foodId, schema.foods.id))
      .where(sql`${schema.recipeIngredients.recipeId} IN ${recipeIds}`)
      .orderBy(schema.recipeIngredients.sortOrder);

      const byRecipe = new Map<number, typeof ingRows>();
      for (const r of ingRows) {
        const arr = byRecipe.get(r.recipeId) ?? [];
        arr.push(r);
        byRecipe.set(r.recipeId, arr);
      }
      return {
        recipes: recipeRows.map(rec => {
          const ings = byRecipe.get(rec.id) ?? [];
          const ingredients = ings.map(i => {
            const ratio = i.portionGrams / i.defaultGrams;
            return {
              foodId: i.foodId,
              foodName: i.foodName,
              brand: i.brand,
              portionGrams: i.portionGrams,
              sortOrder: i.sortOrder,
              protein: +(i.proteinPer * ratio).toFixed(1),
              carbs: +(i.carbsPer * ratio).toFixed(1),
              fat: +(i.fatPer * ratio).toFixed(1),
              calories: Math.round(i.caloriesPer * ratio),
            };
          });
          const totals = ingredients.reduce((a,b)=>({
            protein: a.protein+b.protein,
            carbs: a.carbs+b.carbs,
            fat: a.fat+b.fat,
            calories: a.calories+b.calories,
          }), {protein:0,carbs:0,fat:0,calories:0});
          return {
            id: rec.id,
            name: rec.name,
            note: rec.note,
            ingredients,
            totals,
          };
        }),
      };
    },
  }),

  addRecipe: defineAction({
    request: z.object({
      name: z.string().min(1),
      note: z.string().optional(),
      ingredients: z.array(RecipeIngredientInput).min(1),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const recRows = await db.insert(schema.recipes).values({
        name: args.name,
        note: args.note ?? null,
      }).returning({ id: schema.recipes.id });
      const rec = recRows[0];
      if (!rec) throw new Error("insert failed");
      await db.insert(schema.recipeIngredients).values(args.ingredients.map((ing, idx) => ({
        recipeId: rec.id,
        foodId: ing.foodId,
        portionGrams: ing.portionGrams,
        sortOrder: ing.sortOrder ?? idx,
      })));
      ctx.invalidateQueries();
      return { id: rec.id };
    },
  }),

  updateRecipe: defineAction({
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).optional(),
      note: z.string().nullable().optional(),
      ingredients: z.array(RecipeIngredientInput).optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.name !== undefined || args.note !== undefined) {
        await db.update(schema.recipes).set({
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.note !== undefined ? { note: args.note } : {}),
          updatedAt: new Date(),
        }).where(eq(schema.recipes.id, args.id));
      }
      if (args.ingredients) {
        await db.delete(schema.recipeIngredients).where(eq(schema.recipeIngredients.recipeId, args.id));
        await db.insert(schema.recipeIngredients).values(args.ingredients.map((ing, idx) => ({
          recipeId: args.id,
          foodId: ing.foodId,
          portionGrams: ing.portionGrams,
          sortOrder: ing.sortOrder ?? idx,
        })));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteRecipe: defineAction({
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.recipes).where(eq(schema.recipes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  duplicateRecipe: defineAction({
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const srcRows = await db.select().from(schema.recipes).where(eq(schema.recipes.id, args.id));
      const src = srcRows[0];
      if (!src) throw new Error("recipe not found");
      const recRows = await db.insert(schema.recipes).values({
        name: src.name + " (copy)",
        note: src.note,
      }).returning({ id: schema.recipes.id });
      const rec = recRows[0];
      if (!rec) throw new Error("insert failed");
      const ings = await db.select().from(schema.recipeIngredients).where(eq(schema.recipeIngredients.recipeId, args.id));
      if (ings.length) {
        await db.insert(schema.recipeIngredients).values(ings.map(i => ({
          recipeId: rec.id,
          foodId: i.foodId,
          portionGrams: i.portionGrams,
          sortOrder: i.sortOrder,
        })));
      }
      ctx.invalidateQueries();
      return { id: rec.id };
    },
  }),

  seedFoods: defineAction({
    request: z.object({}),
    response: z.object({ inserted: z.number(), skipped: z.boolean() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const cntRows = await db.select({ c: sql<number>`count(*)` }).from(schema.foods);
      const c = cntRows[0]?.c ?? 0;
      if (c > 0) return { inserted: 0, skipped: true };
      const builtin: Array<typeof schema.foods.$inferInsert> = [
        { name: "Chicken breast", brand: "grilled", calories: 165, protein: 31, carbs: 0, fat: 3.6, basis: "per_100g", defaultGrams: 100, isCustom: false },
        { name: "Eggs", brand: "large", calories: 72, protein: 6, carbs: 0.4, fat: 5, basis: "per_serving", defaultGrams: 50, isCustom: false },
        { name: "Greek yogurt", brand: "plain 0%", calories: 100, protein: 17, carbs: 6, fat: 0, basis: "per_serving", defaultGrams: 170, isCustom: false },
        { name: "Whey protein", brand: "isolate", calories: 120, protein: 25, carbs: 2, fat: 1, basis: "per_serving", defaultGrams: 32, isCustom: false },
        { name: "White rice, cooked", brand: null, calories: 205, protein: 4.3, carbs: 45, fat: 0.4, basis: "per_serving", defaultGrams: 158, isCustom: false },
        { name: "Brown rice, cooked", brand: null, calories: 216, protein: 5, carbs: 45, fat: 1.8, basis: "per_serving", defaultGrams: 195, isCustom: false },
        { name: "Rolled oats, dry", brand: null, calories: 150, protein: 5, carbs: 27, fat: 2.5, basis: "per_serving", defaultGrams: 40, isCustom: false },
        { name: "Banana", brand: null, calories: 105, protein: 1.3, carbs: 27, fat: 0.4, basis: "per_serving", defaultGrams: 118, isCustom: false },
        { name: "Almonds", brand: null, calories: 164, protein: 6, carbs: 6, fat: 14, basis: "per_serving", defaultGrams: 28, isCustom: false },
        { name: "Avocado", brand: null, calories: 160, protein: 2, carbs: 8.5, fat: 14.7, basis: "per_100g", defaultGrams: 100, isCustom: false },
        { name: "Olive oil", brand: null, calories: 120, protein: 0, carbs: 0, fat: 14, basis: "per_serving", defaultGrams: 14, isCustom: false },
        { name: "Salmon fillet", brand: null, calories: 208, protein: 20, carbs: 0, fat: 13, basis: "per_100g", defaultGrams: 100, isCustom: false },
        { name: "Tuna, canned in water", brand: null, calories: 116, protein: 25, carbs: 0, fat: 1, basis: "per_100g", defaultGrams: 100, isCustom: false },
        { name: "Cottage cheese 2%", brand: null, calories: 90, protein: 12, carbs: 5, fat: 2.5, basis: "per_serving", defaultGrams: 113, isCustom: false },
        { name: "Cold brew, black", brand: null, calories: 5, protein: 0, carbs: 1, fat: 0, basis: "per_serving", defaultGrams: 355, isCustom: false },
        { name: "Creatine monohydrate", brand: null, calories: 0, protein: 0, carbs: 0, fat: 0, basis: "per_serving", defaultGrams: 5, isCustom: false },
        { name: "Honey", brand: null, calories: 64, protein: 0.1, carbs: 17, fat: 0, basis: "per_serving", defaultGrams: 21, isCustom: false },
        { name: "Ice", brand: null, calories: 0, protein: 0, carbs: 0, fat: 0, basis: "per_serving", defaultGrams: 100, isCustom: false },
      ];
      await db.insert(schema.foods).values(builtin);
      ctx.invalidateQueries();
      // Seed Protein Coffee recipe if we just inserted foods
      const foods = await db.select({ id: schema.foods.id, name: schema.foods.name }).from(schema.foods);
      const find = (n: string) => foods.find(f => f.name.toLowerCase().includes(n.toLowerCase()))?.id;
      const coffeeId = find("cold brew");
      const wheyId = find("whey protein");
      const creatineId = find("creatine");
      const iceId = find("ice");
      const honeyId = find("honey");
      if (coffeeId && wheyId && creatineId) {
        const recRows = await db.insert(schema.recipes).values({
          name: "Protein Coffee",
          note: "Rena's commute shake – toggle honey off to cut carbs",
        }).returning({ id: schema.recipes.id });
        const rec = recRows[0];
        if (rec) {
          const ings = [
            coffeeId && { foodId: coffeeId, portionGrams: 355, sortOrder: 0 },
            wheyId && { foodId: wheyId, portionGrams: 32, sortOrder: 1 },
            creatineId && { foodId: creatineId, portionGrams: 5, sortOrder: 2 },
            iceId && { foodId: iceId, portionGrams: 100, sortOrder: 3 },
            honeyId && { foodId: honeyId, portionGrams: 10, sortOrder: 4 },
          ].filter(Boolean) as Array<{foodId:number;portionGrams:number;sortOrder:number}>;
          if (ings.length) {
            await db.insert(schema.recipeIngredients).values(ings.map(i => ({ recipeId: rec.id, ...i })));
          }
        }
      }
      return { inserted: builtin.length, skipped: false };
    },
  }),

  getSyncStatus: defineAction({
    request: z.object({}),
    response: z.object({
      mealCount: z.number(),
      lastMealAt: z.string().nullable(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const cntRows = await db.select({ c: sql<number>`count(*)` }).from(schema.meals);
      const c = cntRows[0]?.c ?? 0;
      const lastRows = await db.select({ createdAt: schema.meals.createdAt }).from(schema.meals).orderBy(desc(schema.meals.id)).limit(1);
      const last = lastRows[0];
      return { mealCount: Number(c), lastMealAt: last?.createdAt ? last.createdAt.toISOString() : null };
    },
  }),
} satisfies ActionsModule;
