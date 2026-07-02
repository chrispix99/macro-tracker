import type { Food } from "./store";

export const BUILTIN_FOODS: Food[] = [
  // Rena / Chris staples
  { id: "custom-protein-coffee", name: "Protein coffee", brand: "Rena-style", per: 350, protein: 30, carbs: 4, fat: 2, calories: 155 },
  { id: "food-diet-coke", name: "Diet Coke w/ lime", per: 355, protein: 0, carbs: 0, fat: 0, calories: 0 },
  { id: "food-whey", name: "Whey protein", brand: "isolate", per: 32, protein: 25, carbs: 2, fat: 1, calories: 120 },

  // Proteins
  { id: "food-chicken-breast", name: "Chicken breast", brand: "grilled", per: 100, protein: 31, carbs: 0, fat: 3.6, calories: 165 },
  { id: "food-ground-beef-93", name: "Ground beef 93%", per: 100, protein: 21, carbs: 0, fat: 10, calories: 176 },
  { id: "food-salmon", name: "Salmon fillet", per: 100, protein: 20, carbs: 0, fat: 13, calories: 208 },
  { id: "food-tuna-can", name: "Tuna, canned in water", per: 100, protein: 25, carbs: 0, fat: 1, calories: 116 },
  { id: "food-eggs", name: "Eggs", brand: "large", per: 50, protein: 6, carbs: 0.4, fat: 5, calories: 72 },
  { id: "food-egg-whites", name: "Egg whites", per: 100, protein: 11, carbs: 0.7, fat: 0.2, calories: 52 },
  { id: "food-turkey-slice", name: "Turkey breast deli", per: 56, protein: 12, carbs: 1, fat: 0.5, calories: 60 },
  { id: "food-tofu", name: "Tofu firm", per: 100, protein: 8, carbs: 1.9, fat: 4.8, calories: 76 },

  // Dairy
  { id: "food-greek-yogurt", name: "Greek yogurt", brand: "plain 0%", per: 170, protein: 17, carbs: 6, fat: 0, calories: 100 },
  { id: "food-cottage", name: "Cottage cheese 2%", per: 113, protein: 12, carbs: 5, fat: 2.5, calories: 90 },
  { id: "food-milk", name: "Milk 2%", per: 244, protein: 8, carbs: 12, fat: 5, calories: 122 },
  { id: "food-cheddar", name: "Cheddar cheese", per: 28, protein: 7, carbs: 0, fat: 9, calories: 110 },

  // Carbs / grains
  { id: "food-rice-cooked", name: "White rice, cooked", per: 158, protein: 4.3, carbs: 45, fat: 0.4, calories: 205 },
  { id: "food-brown-rice", name: "Brown rice, cooked", per: 195, protein: 5, carbs: 45, fat: 1.8, calories: 216 },
  { id: "food-oats", name: "Rolled oats, dry", per: 40, protein: 5, carbs: 27, fat: 2.5, calories: 150 },
  { id: "food-bread", name: "Whole wheat bread", per: 45, protein: 5, carbs: 20, fat: 1.5, calories: 110 },
  { id: "food-tortilla", name: "Flour tortilla", brand: "8 inch", per: 49, protein: 4, carbs: 26, fat: 4, calories: 150 },
  { id: "food-pasta-cooked", name: "Pasta, cooked", per: 140, protein: 5, carbs: 31, fat: 1, calories: 158 },
  { id: "food-bagel", name: "Bagel", per: 95, protein: 10, carbs: 55, fat: 1.5, calories: 270 },
  { id: "food-banana", name: "Banana", per: 118, protein: 1.3, carbs: 27, fat: 0.4, calories: 105 },
  { id: "food-apple", name: "Apple", per: 182, protein: 0.5, carbs: 25, fat: 0.3, calories: 95 },
  { id: "food-blueberries", name: "Blueberries", per: 148, protein: 1.1, carbs: 21, fat: 0.5, calories: 84 },
  { id: "food-sweet-potato", name: "Sweet potato, baked", per: 130, protein: 2, carbs: 26, fat: 0.1, calories: 103 },
  { id: "food-potato", name: "Russet potato", per: 150, protein: 4, carbs: 34, fat: 0.2, calories: 145 },

  // Fats / nuts
  { id: "food-almonds", name: "Almonds", per: 28, protein: 6, carbs: 6, fat: 14, calories: 164 },
  { id: "food-peanut-butter", name: "Peanut butter", per: 32, protein: 8, carbs: 7, fat: 16, calories: 190 },
  { id: "food-avocado", name: "Avocado", per: 100, protein: 2, carbs: 8.5, fat: 14.7, calories: 160 },
  { id: "food-olive-oil", name: "Olive oil", per: 14, protein: 0, carbs: 0, fat: 14, calories: 120 },

  // Airport / convenience
  { id: "food-jerky", name: "Beef jerky", per: 28, protein: 9, carbs: 3, fat: 1.5, calories: 70 },
  { id: "food-protein-bar", name: "Protein bar", brand: "typical", per: 60, protein: 20, carbs: 22, fat: 7, calories: 210 },
  { id: "food-pretzels", name: "Pretzels", per: 28, protein: 3, carbs: 23, fat: 1, calories: 110 },
  { id: "food-trail-mix", name: "Trail mix", per: 40, protein: 5, carbs: 18, fat: 12, calories: 180 },

  // Quick meals
  { id: "food-rotisserie-chicken", name: "Rotisserie chicken", per: 100, protein: 24, carbs: 0, fat: 10, calories: 190 },
  { id: "food-deli-ham", name: "Deli ham", per: 56, protein: 10, carbs: 2, fat: 2, calories: 66 },
  { id: "food-bacon", name: "Bacon", per: 24, protein: 3, carbs: 0, fat: 9, calories: 90 },

  // Veggies (low cal, for completeness)
  { id: "food-broccoli", name: "Broccoli, cooked", per: 100, protein: 2.4, carbs: 7, fat: 0.4, calories: 35 },
  { id: "food-spinach", name: "Spinach, raw", per: 30, protein: 0.9, carbs: 1.1, fat: 0.1, calories: 7 },
  { id: "food-peppers", name: "Bell peppers", per: 100, protein: 1, carbs: 6, fat: 0.3, calories: 26 },

  // Condiments / extras
  { id: "food-ketchup", name: "Ketchup", per: 17, protein: 0, carbs: 5, fat: 0, calories: 20 },
  { id: "food-mayo", name: "Mayo", per: 14, protein: 0, carbs: 0, fat: 10, calories: 90 },
  { id: "food-salsa", name: "Salsa", per: 30, protein: 0.3, carbs: 2, fat: 0, calories: 10 },
  { id: "food-hot-sauce", name: "Hot sauce", per: 5, protein: 0, carbs: 0, fat: 0, calories: 0 },

  // Coffee / drinks
  { id: "food-cold-brew", name: "Cold brew, black", per: 355, protein: 0, carbs: 1, fat: 0, calories: 5 },
  { id: "food-oj", name: "Orange juice", per: 240, protein: 1.7, carbs: 26, fat: 0.5, calories: 112 },

  // Breakfast
  { id: "food-bagel-cc", name: "Bagel + cream cheese", per: 125, protein: 11, carbs: 56, fat: 9, calories: 340 },
  { id: "food-oatmeal-bowl", name: "Oatmeal bowl", brand: "with milk + banana", per: 350, protein: 13, carbs: 62, fat: 6, calories: 340 },
];

export function searchFoods(query: string, allFoods: Food[]): Food[] {
  const q = query.trim().toLowerCase();
  if (!q) return allFoods.slice(0, 24);
  const terms = q.split(/\s+/);
  return allFoods.filter(f => {
    const hay = (f.name + " " + (f.brand ?? "")).toLowerCase();
    return terms.every(t => hay.includes(t));
  }).slice(0, 60);
}

export function scaleFood(food: Food, grams: number) {
  const r = grams / food.per;
  return {
    protein: +(food.protein * r).toFixed(1),
    carbs: +(food.carbs * r).toFixed(1),
    fat: +(food.fat * r).toFixed(1),
    calories: Math.round(food.calories * r),
  };
}
