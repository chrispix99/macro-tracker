import * as React from "react";

const LS_KEY = "macro-tracker:v1";

export type Targets = { protein: number; carbs: number; fat: number; calories: number };

export type Food = {
  id: string;
  name: string;
  brand?: string;
  per: number; // grams for this nutrition block
  protein: number;
  carbs: number;
  fat: number;
  calories: number;
  isCustom?: boolean;
};

export type LoggedFood = {
  foodId: string;
  name: string;
  grams: number;
  protein: number;
  carbs: number;
  fat: number;
  calories: number;
};

export type MealEntry = {
  id: string;
  date: string; // YYYY-MM-DD local
  time: string; // HH:MM
  foods: LoggedFood[];
  note?: string;
  serverId?: number;
};

export type Preset = {
  id: string;
  name: string;
  foods: { foodId: string; grams: number }[];
};

export type WeightEntry = { date: string; weight: number; unit: "lbs" | "kg" };

export type Settings = {
  renaMode: boolean;
};

type Store = {
  targets: Targets;
  meals: MealEntry[];
  customFoods: Food[];
  presets: Preset[];
  weights: WeightEntry[];
  favorites: string[]; // legacy string foodIds
  favoriteFoodIds: number[];
  favoriteRecipeIds: number[];
  streakFreeze?: number;
  settings: Settings;
};

const defaultTargets: Targets = {
  protein: 180,
  carbs: 220,
  fat: 70,
  calories: 2200,
};

const defaultPresets: Preset[] = [
  { id: "preset-coffee", name: "Commute protein coffee", foods: [ { foodId: "custom-protein-coffee", grams: 350 } ] },
  { id: "preset-airport", name: "Airport snack", foods: [ { foodId: "food-greek-yogurt", grams: 170 }, { foodId: "food-almonds", grams: 28 } ] },
  { id: "preset-postgym", name: "Post-gym", foods: [ { foodId: "food-whey", grams: 32 }, { foodId: "food-banana", grams: 118 } ] },
];

function load(): Store {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) throw new Error("empty");
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      targets: parsed.targets ?? defaultTargets,
      meals: parsed.meals ?? [],
      customFoods: parsed.customFoods ?? [],
      presets: parsed.presets ?? defaultPresets,
      weights: parsed.weights ?? [],
      favorites: parsed.favorites ?? [],
      favoriteFoodIds: (parsed as any).favoriteFoodIds ?? [],
      favoriteRecipeIds: (parsed as any).favoriteRecipeIds ?? [],
      streakFreeze: parsed.streakFreeze,
      settings: {
        renaMode: parsed.settings?.renaMode ?? false,
      },
    };
  } catch {
    return {
      targets: defaultTargets,
      meals: [],
      customFoods: [],
      presets: defaultPresets,
      weights: [],
      favorites: [],
      favoriteFoodIds: [],
      favoriteRecipeIds: [],
      settings: { renaMode: false },
    };
  }
}

function save(s: Store) {
  localStorage.setItem(LS_KEY, JSON.stringify(s));
}

let store: Store = load();

const listeners = new Set<() => void>();
function emit() { save(store); listeners.forEach(fn => fn()); }

export const macroStore = {
  get() { return store; },
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  setTargets(t: Targets) { store.targets = t; emit(); },
  setRenaMode(on: boolean) { store.settings.renaMode = on; emit(); },
  addMeal(m: MealEntry) { store.meals.unshift(m); emit(); },
  updateMeal(id: string, patch: Partial<Omit<MealEntry,"id">>) { const i = store.meals.findIndex(x => x.id === id); if (i >= 0) { const cur = store.meals[i]!; store.meals[i] = { ...cur, ...patch }; emit(); } },
  deleteMeal(id: string) { store.meals = store.meals.filter(m => m.id !== id); emit(); },
  addCustomFood(f: Food) { store.customFoods.push(f); emit(); },
  toggleFavorite(foodId: string) {
    const i = store.favorites.indexOf(foodId);
    if (i >= 0) store.favorites.splice(i, 1);
    else store.favorites.unshift(foodId);
    store.favorites = store.favorites.slice(0, 24);
    emit();
  },
  toggleFavoriteFood(id: number) {
    const i = store.favoriteFoodIds.indexOf(id);
    if (i >= 0) store.favoriteFoodIds.splice(i, 1);
    else store.favoriteFoodIds.unshift(id);
    emit();
  },
  toggleFavoriteRecipe(id: number) {
    const i = store.favoriteRecipeIds.indexOf(id);
    if (i >= 0) store.favoriteRecipeIds.splice(i, 1);
    else store.favoriteRecipeIds.unshift(id);
    emit();
  },
  isFoodFavorited(id: number) { return store.favoriteFoodIds.includes(id); },
  isRecipeFavorited(id: number) { return store.favoriteRecipeIds.includes(id); },
  addPreset(p: Preset) { store.presets.push(p); emit(); },
  deletePreset(id: string) { store.presets = store.presets.filter(p => p.id !== id); emit(); },
  addWeight(w: WeightEntry) {
    store.weights = store.weights.filter(x => x.date !== w.date);
    store.weights.push(w);
    store.weights.sort((a,b)=>a.date.localeCompare(b.date));
    emit();
  },
  exportCsv(): string {
    const rows = [["date","time","food","grams","protein","carbs","fat","calories","meal_id"]];
    for (const m of store.meals) {
      for (const f of m.foods) {
        rows.push([m.date, m.time, f.name, String(f.grams), String(f.protein), String(f.carbs), String(f.fat), String(f.calories), m.id]);
      }
    }
    return rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
  },
  resetAll() {
    localStorage.removeItem(LS_KEY);
    store = load();
    emit();
  }
};

export function useMacroStore() {
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => macroStore.subscribe(() => setTick(t => t + 1)), []);
  return { ...macroStore.get(), _tick: tick };
}
