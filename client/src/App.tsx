import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { macroStore, useMacroStore, type LoggedFood, type MealEntry, type Targets } from "./store";
import { api, type ApiResponse } from "./api";

type ServerFood = ApiResponse<typeof api, "listFoods">["foods"][number];
type ServerRecipe = ApiResponse<typeof api, "listRecipes">["recipes"][number];

function todayStr() { return new Date().toLocaleDateString("en-CA"); }
function timeStr() { const d = new Date(); return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; }

type EditableItem = {
  name: string;
  grams: number;
  protein: number;
  carbs: number;
  fat: number;
  calories: number;
};

function scaleServerFood(f: ServerFood, grams: number) {
  const r = grams / f.defaultGrams;
  return {
    protein: +(f.protein * r).toFixed(1),
    carbs: +(f.carbs * r).toFixed(1),
    fat: +(f.fat * r).toFixed(1),
    calories: Math.round(f.calories * r),
  };
}

export function App() {
  const s = useMacroStore();
  const queryClient = useQueryClient();
  const [date, setDate] = React.useState(todayStr());
  const [tab, setTab] = React.useState<"log"|"foods"|"recipes">("log");
  const [snapOpen, setSnapOpen] = React.useState(false);
  const [editMeal, setEditMeal] = React.useState<MealEntry | null>(null);
  const [targetsOpen, setTargetsOpen] = React.useState(false);
  const [weightOpen, setWeightOpen] = React.useState(false);
  const [foodEditor, setFoodEditor] = React.useState<ServerFood | null | "new">(null);
  const [recipeEditor, setRecipeEditor] = React.useState<ServerRecipe | null | "new">(null);
  const [recipeQuickLog, setRecipeQuickLog] = React.useState<ServerRecipe | null>(null);
  const [singleFoodLog, setSingleFoodLog] = React.useState<ServerFood | null>(null);

  // sync meals from server
  const serverMeals = useMutation({
    mutationFn: (d: string) => api.listMeals({ date: d, limit: 100 }),
    onSuccess: (res) => {
      for (const m of res.meals) {
        let local = s.meals.find(lm => lm.serverId === m.id);
        if (!local) {
          local = s.meals.find(lm =>
            lm.date === m.date && lm.time === m.time && (lm.note ?? "") === (m.note ?? "") &&
            lm.foods.length === m.foods.length &&
            lm.foods.every((lf, i) => lf.name === m.foods[i]?.name)
          );
          if (local) { macroStore.updateMeal(local.id, { serverId: m.id }); continue; }
        }
        if (local) continue;
        macroStore.addMeal({
          id: `srv-${m.id}-${Date.now()}`,
          serverId: m.id,
          date: m.date,
          time: m.time,
          note: m.note ?? undefined,
          foods: m.foods.map(f => ({
            foodId: `srv-${m.id}-${Math.random().toString(36).slice(2)}`,
            name: f.name,
            grams: f.grams,
            protein: f.protein,
            carbs: f.carbs,
            fat: f.fat,
            calories: f.calories,
          })),
        });
      }
    },
  });
  React.useEffect(() => { serverMeals.mutate(date); }, [date]);

  const foodsQ = useQuery({ queryKey: ["foods"], queryFn: () => api.listFoods({ limit: 200 }) });
  const recipesQ = useQuery({ queryKey: ["recipes"], queryFn: () => api.listRecipes({}) });

  const foods = foodsQ.data?.foods ?? [];
  const recipes = recipesQ.data?.recipes ?? [];

  const dayMeals = s.meals.filter(m => m.date === date);
  const totals = dayMeals.flatMap(m => m.foods).reduce((a, f) => ({
    protein: a.protein + f.protein,
    carbs: a.carbs + f.carbs,
    fat: a.fat + f.fat,
    calories: a.calories + f.calories,
  }), { protein: 0, carbs: 0, fat: 0, calories: 0 });

  const t = s.targets;
  const pct = {
    protein: Math.min(1, totals.protein / t.protein),
    carbs: Math.min(1, totals.carbs / t.carbs),
    fat: Math.min(1, totals.fat / t.fat),
    calories: Math.min(1, totals.calories / t.calories),
  };
  const proteinLeft = Math.max(0, Math.round(t.protein - totals.protein));
  const streak = calcStreak(s.meals, t);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <header className="sticky top-0 z-30 bg-[var(--bg)]/90 backdrop-blur border-b border-[var(--border)] pt-safe">
        <div className="max-w-[520px] mx-auto px-4 py-3 flex items-center justify-between">
          <div>
            <div className="font-display text-[22px] font-[700]">Macro Tracker</div>
            <div className="text-[12px] text-[var(--dim)]">Protein-first · Rena mode {s.settings.renaMode ? "on" : "off"}</div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={()=>setWeightOpen(true)} className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)]">Weight</button>
            <button onClick={()=>setTargetsOpen(true)} className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)]">Targets</button>
          </div>
        </div>
        <div className="max-w-[520px] mx-auto px-4 pb-2 flex gap-2 text-[13px] font-[600]">
          {(["log","foods","recipes"] as const).map(k => (
            <button key={k} onClick={()=>setTab(k)} className={`px-3 py-1.5 rounded-full border ${tab===k ? "bg-[var(--accent)] text-white border-[var(--accent)]":"bg-[var(--surface)] border-[var(--border)]"}`}>{k==="log"?"Log":k==="foods"?"Foods":"Recipes"}</button>
          ))}
        </div>
      </header>

      <main className="max-w-[520px] mx-auto px-4 pb-28">
        {tab==="log" && (
          <>
            <div className="flex items-center justify-between mt-4 mb-3">
              <div className="flex items-center gap-2">
                <input type="date" value={date} onChange={e=>setDate(e.target.value)} className="bg-transparent text-[14px] outline-none" />
                {date === todayStr() && <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--surface)] text-[var(--dim)]">today</span>}
              </div>
              <div className="text-[12px] text-[var(--dim)]">🔥 {streak}d streak</div>
            </div>

            <section className="rounded-[24px] bg-[var(--surface)] border border-[var(--border)] p-5 shadow-sm">
              <div className="flex items-center gap-5">
                <div className="shrink-0"><Ring label="P" value={pct.protein} color="var(--accent)" size={84} /></div>
                <div className="flex-1 min-w-0">
                  <div className="font-display text-[34px] leading-tight font-[700]">{proteinLeft}g</div>
                  <div className="text-[13px] text-[var(--dim)]">protein left to hit</div>
                  <div className="text-[12px] mt-1">{Math.round(totals.protein)} / {t.protein}g · {Math.round(pct.protein*100)}%</div>
                  {pct.protein >= 1 && <div className="text-[12px] text-[var(--success)] font-[600] mt-1">🎉 Protein goal hit!</div>}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3 mt-4 text-center">
                <MiniRing label="Carbs" v={pct.carbs} color="var(--accent-2)" val={`${Math.round(totals.carbs)}g`} target={`${t.carbs}g`} />
                <MiniRing label="Fat" v={pct.fat} color="var(--accent-3)" val={`${Math.round(totals.fat)}g`} target={`${t.fat}g`} />
                <MiniRing label="Cals" v={pct.calories} color="var(--accent-4)" val={`${totals.calories}`} target={`${t.calories}`} />
              </div>
            </section>

            <section className="mt-5">
              <h2 className="font-display text-[18px] font-[600] mb-2">Quick add</h2>
              {(() => {
                const favFoods = foods.filter(f => s.favoriteFoodIds.includes(f.id));
                const favRecipes = recipes.filter(r => s.favoriteRecipeIds.includes(r.id));
                const hasFavs = favFoods.length + favRecipes.length > 0;
                if (!hasFavs) {
                  return (
                    <div className="rounded-[18px] border border-dashed border-[var(--border)] p-4 text-[13px] text-[var(--dim)] mb-3">
                      ★ Favorite ingredients and recipes from the Foods / Recipes tabs – they'll show here as one-tap shortcuts.
                      {recipes.length > 0 && " Protein Coffee is auto-seeded – go star it!"}
                    </div>
                  );
                }
                return (
                  <div className="mb-3 space-y-2">
                    {favRecipes.length > 0 && (
                      <div>
                        <div className="text-[11px] text-[var(--dim)] mb-1">★ Recipes</div>
                        <div className="grid grid-cols-2 gap-2">
                          {favRecipes.map(r => (
                            <button key={r.id} onClick={()=>setRecipeQuickLog(r)} className="text-left rounded-[18px] bg-[var(--surface)] border border-[var(--border)] px-3 py-3 active:scale-[0.98] transition">
                              <div className="font-[600] text-[14px]">★ {r.name}</div>
                              <div className="text-[11px] text-[var(--dim)] mt-1">{Math.round(r.totals.protein)}p · {Math.round(r.totals.carbs)}c · {Math.round(r.totals.fat)}f</div>
                              <div className="text-[11px] text-[var(--dim)]">{r.totals.calories} kcal</div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {favFoods.length > 0 && (
                      <div>
                        <div className="text-[11px] text-[var(--dim)] mb-1">★ Ingredients</div>
                        <div className="flex flex-wrap gap-2">
                          {favFoods.map(f => (
                            <button key={f.id} onClick={()=>setSingleFoodLog(f)} className="px-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--border)] text-[13px] active:scale-[0.98]">
                              ★ {f.name} <span className="text-[var(--dim)]">· {f.protein}p</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="grid grid-cols-[1fr_auto] gap-2 mt-3">
                <button onClick={()=>setSnapOpen(true)} className="py-4 rounded-[20px] bg-[var(--accent)] text-white font-[700] text-[16px] shadow-sm active:scale-[0.99] transition">📷 Snap Meal</button>
                <button onClick={()=>setTab("foods")} className="px-4 py-4 rounded-[20px] bg-[var(--surface)] border border-[var(--border)] font-[600] text-[14px]">Foods</button>
              </div>
              <div className="mt-2 text-[11px] text-[var(--dim)] text-center">Snap → AI macros · Foods tab for full library · Recipes tab to build meals</div>
            </section>

            <section className="mt-7">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-display text-[16px] font-[600]">Today</h3>
                <span className="text-[11px] text-[var(--dim)]">tap to edit</span>
              </div>
              {dayMeals.length === 0 ? (
                <div className="rounded-[20px] border border-dashed border-[var(--border)] p-6 text-center text-[var(--dim)] text-[14px]">Nothing logged yet.</div>
              ) : (
                <div className="space-y-2">
                  {dayMeals.map(m => {
                    const mp = m.foods.reduce((a,b)=>a+b.protein,0);
                    const mc = m.foods.reduce((a,b)=>a+b.carbs,0);
                    const mf = m.foods.reduce((a,b)=>a+b.fat,0);
                    const mk = m.foods.reduce((a,b)=>a+b.calories,0);
                    return (
                      <button key={m.id} onClick={()=>setEditMeal(m)} className="w-full text-left rounded-[18px] bg-[var(--surface)] border border-[var(--border)] px-4 py-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] text-[var(--dim)]">{m.time} {m.note ? "· " + m.note : ""} {m.serverId ? " · ☁︎" : ""}</div>
                            <div className="text-[14px] truncate">{m.foods.map(f=>f.name).join(" · ")}</div>
                            <div className="text-[12px] text-[var(--dim)]">{Math.round(mp)}p · {Math.round(mc)}c · {Math.round(mf)}f · {mk} kcal</div>
                          </div>
                          <div className="text-[11px] text-[var(--dim)] shrink-0 pt-0.5">Edit →</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {tab==="foods" && (
          <FoodLibrary
            foods={foods}
            loading={foodsQ.isPending}
            onAdd={()=>setFoodEditor("new")}
            onEdit={(f)=>setFoodEditor(f)}
            onLog={(f)=>setSingleFoodLog(f)}
          />
        )}
        {tab==="recipes" && (
          <RecipeLibrary
            recipes={recipes}
            loading={recipesQ.isPending}
            onNew={()=>setRecipeEditor("new")}
            onEdit={(r)=>setRecipeEditor(r)}
            onLog={(r)=>setRecipeQuickLog(r)}
          />
        )}

        <section className="mt-8 text-[12px] text-[var(--dim)]">
          <WeeklyStrip meals={s.meals} targets={t} />
        </section>
      </main>

      {snapOpen && <SnapMealSheet renaMode={s.settings.renaMode} proteinLeft={proteinLeft} onClose={()=>setSnapOpen(false)} onConfirm={(foods, note)=>{
        // foods already logged server-side inside SnapMealSheet, just mirror locally
        const entry: MealEntry = { id: Math.random().toString(36).slice(2), date, time: timeStr(), foods, note };
        macroStore.addMeal(entry);
        setSnapOpen(false);
        queryClient.invalidateQueries({ queryKey: ["meals"] });
      }} />}
      {editMeal && <EditMealSheet meal={editMeal} renaMode={s.settings.renaMode} onClose={()=>setEditMeal(null)} onSaved={(updatedFoods, note, date2, time2)=>{
        macroStore.updateMeal(editMeal.id, { foods: updatedFoods, note, date: date2, time: time2 });
        setEditMeal(null);
      }} onDeleted={()=>{ macroStore.deleteMeal(editMeal.id); setEditMeal(null); }} />}
      {targetsOpen && <TargetsSheet targets={t} renaMode={s.settings.renaMode} onToggleRena={(v)=>macroStore.setRenaMode(v)} onClose={()=>setTargetsOpen(false)} onSave={t2=>{macroStore.setTargets(t2); setTargetsOpen(false);}} />}
      {weightOpen && <WeightSheet weights={s.weights} onClose={()=>setWeightOpen(false)} onSave={w=>{macroStore.addWeight(w); setWeightOpen(false);}} />}

      {foodEditor !== null && <FoodEditorSheet food={foodEditor==="new"?null:foodEditor} onClose={()=>setFoodEditor(null)} />}
      {recipeEditor !== null && <RecipeEditorSheet recipe={recipeEditor==="new"?null:recipeEditor} foods={foods} onClose={()=>setRecipeEditor(null)} />}
      {recipeQuickLog && <RecipeQuickLogSheet recipe={recipeQuickLog} renaMode={s.settings.renaMode} onClose={()=>setRecipeQuickLog(null)} onLogged={()=>{ setRecipeQuickLog(null); serverMeals.mutate(date); }} />}
      {singleFoodLog && <SingleFoodLogSheet food={singleFoodLog} onClose={()=>setSingleFoodLog(null)} onLogged={(logged)=>{
        const entry: MealEntry = { id: Math.random().toString(36).slice(2), date, time: timeStr(), foods: [logged], note: logged.name };
        macroStore.addMeal(entry);
        setSingleFoodLog(null);
      }} />}
    </div>
  );
}

/* ---------- Food Library ---------- */

function FoodLibrary({ foods, loading, onAdd, onEdit, onLog }:{ foods: ServerFood[]; loading: boolean; onAdd:()=>void; onEdit:(f:ServerFood)=>void; onLog:(f:ServerFood)=>void }) {
  const [q, setQ] = React.useState("");
  const s = useMacroStore();
  const filtered = foods.filter(f => {
    if (!q) return true;
    const hay = (f.name + " " + (f.brand ?? "")).toLowerCase();
    return q.toLowerCase().split(/\s+/).every(t => hay.includes(t));
  });
  return (
    <div className="pt-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-display text-[18px] font-[600]">Ingredients</h2>
        <button onClick={onAdd} className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--accent)] text-white font-[600]">+ Add ingredient</button>
      </div>
      <input placeholder="Search ingredients…" value={q} onChange={e=>setQ(e.target.value)} className="w-full px-4 py-3 rounded-[14px] bg-[var(--surface)] border border-[var(--border)] outline-none text-[15px] mb-3" />
      {loading ? <div className="text-[13px] text-[var(--dim)]">Loading…</div> : (
        <div className="space-y-2">
          {filtered.map(f => {
            const fav = s.favoriteFoodIds.includes(f.id);
            return (
            <div key={f.id} className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1" onClick={()=>onEdit(f)} role="button">
                <div className="text-[14px] font-[500] truncate">{f.name}{f.brand ? <span className="text-[var(--dim)]"> · {f.brand}</span> : ""}</div>
                <div className="text-[11px] text-[var(--dim)]">{f.protein}p · {f.carbs}c · {f.fat}f · {f.calories} kcal / {f.defaultGrams}g · {f.basis==="per_100g"?"per 100g":"per serving"}</div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={()=>macroStore.toggleFavoriteFood(f.id)} className="text-[16px]" aria-label="Favorite">{fav ? "★" : "☆"}</button>
                <button onClick={()=>onLog(f)} className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-white text-[12px] font-[600]">Log</button>
              </div>
            </div>
          )})}
          {filtered.length===0 && <div className="text-[13px] text-[var(--dim)]">No foods match. Add a custom one.</div>}
        </div>
      )}
      <div className="text-[11px] text-[var(--dim)] mt-3">Tap to edit · ★ to favorite for quick-log · Log button → portion → save.</div>
    </div>
  );
}

function FoodEditorSheet({ food, onClose }:{ food: ServerFood | null; onClose: ()=>void }) {
  const queryClient = useQueryClient();
  const [f, setF] = React.useState({
    name: food?.name ?? "",
    brand: food?.brand ?? "",
    calories: food?.calories ?? 0,
    protein: food?.protein ?? 0,
    carbs: food?.carbs ?? 0,
    fat: food?.fat ?? 0,
    basis: (food?.basis ?? "per_100g") as "per_100g"|"per_serving",
    defaultGrams: food?.defaultGrams ?? 100,
  });
  const saveMut = useMutation({
    mutationFn: async () => {
      if (food) return api.updateFood({ id: food.id, ...f, brand: f.brand || undefined });
      return api.addFood({ ...f, brand: f.brand || undefined });
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["foods"] }); onClose(); }
  });
  const delMut = useMutation({
    mutationFn: async () => { if (!food) return; return api.deleteFood({ id: food.id }); },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["foods"] }); onClose(); }
  });
  return (
    <Sheet title={food ? "Edit food" : "Add food"} onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <L label="Name"><input className="inp" value={f.name} onChange={e=>setF({...f, name:e.target.value})}/></L>
        <L label="Brand"><input className="inp" value={f.brand} onChange={e=>setF({...f, brand:e.target.value})}/></L>
        <L label="Basis"><select className="inp" value={f.basis} onChange={e=>setF({...f, basis: e.target.value as any})}><option value="per_100g">per 100g</option><option value="per_serving">per serving</option></select></L>
        <L label="Default grams"><input className="inp" type="number" value={f.defaultGrams} onChange={e=>setF({...f, defaultGrams:+e.target.value||0})}/></L>
        <L label="Protein g"><input className="inp" type="number" value={f.protein} onChange={e=>setF({...f, protein:+e.target.value||0})}/></L>
        <L label="Carbs g"><input className="inp" type="number" value={f.carbs} onChange={e=>setF({...f, carbs:+e.target.value||0})}/></L>
        <L label="Fat g"><input className="inp" type="number" value={f.fat} onChange={e=>setF({...f, fat:+e.target.value||0})}/></L>
        <L label="Calories"><input className="inp" type="number" value={f.calories} onChange={e=>setF({...f, calories:+e.target.value||0})}/></L>
      </div>
      <button disabled={!f.name || saveMut.isPending} onClick={()=>saveMut.mutate()} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[600] disabled:opacity-40">{saveMut.isPending?"Saving…":"Save food"}</button>
      {food && <button disabled={delMut.isPending} onClick={()=>{ if(confirm("Delete this food?")) delMut.mutate(); }} className="mt-2 text-[12px] text-red-600 underline">Delete</button>}
      {saveMut.isError && <div className="text-[12px] text-red-600 mt-2">Save failed – {(saveMut.error as any)?.message ?? "try again"}</div>}
      {delMut.isError && <div className="text-[12px] text-red-600 mt-2">Delete failed – food may be used in a recipe.</div>}
    </Sheet>
  );
}

function SingleFoodLogSheet({ food, onClose, onLogged }:{ food: ServerFood; onClose:()=>void; onLogged:(logged: LoggedFood)=>void }) {
  const [grams, setGrams] = React.useState(food.defaultGrams);
  const scaled = scaleServerFood(food, grams);
  const logMut = useMutation({
    mutationFn: () => api.logMeal({ items: [{ name: food.name, protein_g: scaled.protein, carbs_g: scaled.carbs, fat_g: scaled.fat, calories: scaled.calories, grams }], note: food.name }),
    onSuccess: () => {
      onLogged({ foodId: String(food.id), name: food.name, grams, ...scaled });
    }
  });
  return (
    <Sheet title={food.name} onClose={onClose}>
      <div className="text-[12px] text-[var(--dim)] mb-2">{food.brand ?? ""} · {food.protein}p / {food.carbs}c / {food.fat}f · {food.calories} kcal per {food.defaultGrams}g</div>
      <label className="block text-[13px]">Grams
        <input type="number" className="inp mt-1" value={grams} onChange={e=>setGrams(+e.target.value||0)} />
      </label>
      <div className="mt-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13px]">
        {scaled.protein}p · {scaled.carbs}c · {scaled.fat}f · {scaled.calories} kcal
      </div>
      <button disabled={logMut.isPending || grams<=0} onClick={()=>logMut.mutate()} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[700] disabled:opacity-40">{logMut.isPending?"Saving…":"Log to today"}</button>
      {logMut.isError && <div className="text-[12px] text-red-600 mt-2">Log failed.</div>}
    </Sheet>
  );
}

/* ---------- Recipe Library ---------- */

function RecipeLibrary({ recipes, loading, onNew, onEdit, onLog }:{ recipes: ServerRecipe[]; loading:boolean; onNew:()=>void; onEdit:(r:ServerRecipe)=>void; onLog:(r:ServerRecipe)=>void }) {
  const queryClient = useQueryClient();
  const s = useMacroStore();
  const dupMut = useMutation({ mutationFn: (id:number)=>api.duplicateRecipe({id}), onSuccess: ()=>queryClient.invalidateQueries({ queryKey:["recipes"] }) });
  const delMut = useMutation({ mutationFn: (id:number)=>api.deleteRecipe({id}), onSuccess: ()=>queryClient.invalidateQueries({ queryKey:["recipes"] }) });
  return (
    <div className="pt-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-display text-[18px] font-[600]">My Recipes</h2>
        <button onClick={onNew} className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--accent)] text-white font-[600]">+ New recipe</button>
      </div>
      {loading ? <div className="text-[13px] text-[var(--dim)]">Loading…</div> : recipes.length===0 ? <div className="text-[13px] text-[var(--dim)]">No recipes yet.</div> : (
        <div className="space-y-2">
          {recipes.map(r => {
            const fav = s.favoriteRecipeIds.includes(r.id);
            return (
            <div key={r.id} className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] px-3 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0" onClick={()=>onEdit(r)} role="button">
                  <div className="font-[600] text-[15px]">{fav ? "★ " : ""}{r.name}</div>
                  {r.note && <div className="text-[11px] text-[var(--dim)]">{r.note}</div>}
                  <div className="text-[12px] text-[var(--dim)] mt-1">{Math.round(r.totals.protein)}p · {Math.round(r.totals.carbs)}c · {Math.round(r.totals.fat)}f · {r.totals.calories} kcal</div>
                  <div className="text-[11px] text-[var(--dim)]">{r.ingredients.map(i=>i.foodName).join(" · ")}</div>
                </div>
                <button onClick={()=>onLog(r)} className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-white text-[12px] font-[600] shrink-0">Log</button>
              </div>
              <div className="flex gap-3 text-[11px] text-[var(--dim)] mt-2 items-center">
                <button onClick={()=>macroStore.toggleFavoriteRecipe(r.id)} className="text-[14px]">{fav ? "★" : "☆"}</button>
                <button onClick={()=>onEdit(r)} className="underline">Edit</button>
                <button onClick={()=>dupMut.mutate(r.id)} className="underline">Duplicate</button>
                <button onClick={()=>{ if(confirm("Delete recipe?")) delMut.mutate(r.id); }} className="underline text-red-600">Delete</button>
              </div>
            </div>
          )})}
        </div>
      )}
      <div className="text-[11px] text-[var(--dim)] mt-3">★ favorite recipes to pin them to the Log screen for one-tap meal logging.</div>
    </div>
  );
}

function RecipeEditorSheet({ recipe, foods, onClose }:{ recipe: ServerRecipe | null; foods: ServerFood[]; onClose: ()=>void }) {
  const queryClient = useQueryClient();
  const [name, setName] = React.useState(recipe?.name ?? "");
  const [note, setNote] = React.useState(recipe?.note ?? "");
  const [ingredients, setIngredients] = React.useState<{foodId:number; portionGrams:number}[]>(
    recipe ? recipe.ingredients.map(i=>({ foodId: i.foodId, portionGrams: i.portionGrams })) : []
  );
  const [foodSearch, setFoodSearch] = React.useState("");

  const foodsById = React.useMemo(()=>Object.fromEntries(foods.map(f=>[f.id, f])), [foods]);
  const totals = ingredients.reduce((a, ing) => {
    const f = foodsById[ing.foodId];
    if (!f) return a;
    const s = scaleServerFood(f, ing.portionGrams);
    return { protein: a.protein + s.protein, carbs: a.carbs + s.carbs, fat: a.fat + s.fat, calories: a.calories + s.calories };
  }, { protein:0, carbs:0, fat:0, calories:0 });

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload = { name, note: note || undefined, ingredients: ingredients.map((ing, idx)=>({ ...ing, sortOrder: idx })) };
      if (recipe) return api.updateRecipe({ id: recipe.id, ...payload });
      return api.addRecipe(payload);
    },
    onSuccess: ()=>{ queryClient.invalidateQueries({ queryKey:["recipes"]}); onClose(); }
  });

  const addFood = (f: ServerFood) => {
    setIngredients(ings => [...ings, { foodId: f.id, portionGrams: f.defaultGrams }]);
    setFoodSearch("");
  };

  const filteredFoods = foods.filter(f => {
    if (!foodSearch) return false;
    const hay = (f.name + " " + (f.brand ?? "")).toLowerCase();
    return foodSearch.toLowerCase().split(/\s+/).every(t=>hay.includes(t));
  }).slice(0,8);

  return (
    <Sheet title={recipe ? "Edit recipe" : "New recipe"} onClose={onClose}>
      <div className="space-y-3 text-[13px]">
        <L label="Recipe name"><input className="inp" value={name} onChange={e=>setName(e.target.value)} placeholder="Protein Coffee Shake" /></L>
        <L label="Note / category"><input className="inp" value={note} onChange={e=>setNote(e.target.value)} placeholder="Rena – commute" /></L>

        <div>
          <div className="text-[11px] text-[var(--dim)] mb-1">Ingredients ({ingredients.length})</div>
          <div className="space-y-2 max-h-[30vh] overflow-auto pr-1">
            {ingredients.map((ing, idx) => {
              const f = foodsById[ing.foodId];
              const s = f ? scaleServerFood(f, ing.portionGrams) : null;
              return (
                <div key={idx} className="rounded-[12px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-[500] truncate">{f?.name ?? "?"}</div>
                    <div className="text-[11px] text-[var(--dim)]">{s ? `${s.protein}p · ${s.carbs}c · ${s.fat}f · ${s.calories} kcal` : ""}</div>
                  </div>
                  <input type="number" value={Math.round(ing.portionGrams)} onChange={e=>{
                    const g = +e.target.value||0;
                    setIngredients(arr => arr.map((it,i)=> i===idx ? {...it, portionGrams: g} : it));
                  }} className="w-20 inp !py-1 !text-[12px]" aria-label="grams" />
                  <span className="text-[11px] text-[var(--dim)]">g</span>
                  <button onClick={()=>setIngredients(arr=>arr.filter((_,i)=>i!==idx))} className="text-[11px] text-[var(--dim)]">✕</button>
                </div>
              );
            })}
            {ingredients.length===0 && <div className="text-[12px] text-[var(--dim)]">Add ingredients below.</div>}
          </div>
          <div className="mt-2 text-[12px] font-[600]">Total: {Math.round(totals.protein)}p · {Math.round(totals.carbs)}c · {Math.round(totals.fat)}f · {totals.calories} kcal</div>
        </div>

        <div>
          <input placeholder="Search foods to add…" value={foodSearch} onChange={e=>setFoodSearch(e.target.value)} className="w-full px-3 py-2 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] text-[13px] outline-none" />
          {foodSearch && (
            <div className="mt-1 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] max-h-48 overflow-auto">
              {filteredFoods.map(f => (
                <button key={f.id} onClick={()=>addFood(f)} className="w-full text-left px-3 py-2 text-[13px] hover:bg-[var(--bg)]">{f.name} <span className="text-[var(--dim)]">· {f.protein}p</span></button>
              ))}
              {filteredFoods.length===0 && <div className="px-3 py-2 text-[12px] text-[var(--dim)]">No match.</div>}
            </div>
          )}
        </div>

        <button disabled={!name || ingredients.length===0 || saveMut.isPending} onClick={()=>saveMut.mutate()} className="w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[600] disabled:opacity-40">{saveMut.isPending ? "Saving…" : "Save recipe"}</button>
        {saveMut.isError && <div className="text-[12px] text-red-600">Save failed.</div>}
      </div>
    </Sheet>
  );
}

/* ---------- Recipe Quick Log ---------- */

function RecipeQuickLogSheet({ recipe, renaMode, onClose, onLogged }:{ recipe: ServerRecipe; renaMode:boolean; onClose:()=>void; onLogged:()=>void }) {
  const queryClient = useQueryClient();
  const [items, setItems] = React.useState(() =>
    recipe.ingredients.map(i => ({
      foodId: i.foodId,
      name: i.foodName,
      enabled: true,
      grams: i.portionGrams,
      protein: i.protein,
      carbs: i.carbs,
      fat: i.fat,
      calories: i.calories,
      baseProteinPerG: i.protein / i.portionGrams,
      baseCarbsPerG: i.carbs / i.portionGrams,
      baseFatPerG: i.fat / i.portionGrams,
      baseCalPerG: i.calories / i.portionGrams,
    }))
  );
  const [saveBack, setSaveBack] = React.useState(false);

  const updateGrams = (idx: number, grams: number) => {
    setItems(arr => arr.map((it, i) => i===idx ? {
      ...it,
      grams,
      protein: +(it.baseProteinPerG * grams).toFixed(1),
      carbs: +(it.baseCarbsPerG * grams).toFixed(1),
      fat: +(it.baseFatPerG * grams).toFixed(1),
      calories: Math.round(it.baseCalPerG * grams),
    } : it));
  };
  const toggle = (idx:number) => setItems(arr => arr.map((it,i)=> i===idx ? {...it, enabled: !it.enabled} : it));

  const active = items.filter(i=>i.enabled);
  const totals = active.reduce((a,b)=>({ protein:a.protein+b.protein, carbs:a.carbs+b.carbs, fat:a.fat+b.fat, calories:a.calories+b.calories }), {protein:0,carbs:0,fat:0,calories:0});

  const logMut = useMutation({
    mutationFn: async () => {
      const mealItems = active.map(i => ({
        name: i.name,
        protein_g: i.protein,
        carbs_g: i.carbs,
        fat_g: i.fat,
        calories: i.calories,
        grams: i.grams,
      }));
      const res = await api.logMeal({ items: mealItems, note: recipe.name });
      if (saveBack) {
        await api.updateRecipe({
          id: recipe.id,
          ingredients: active.map((it, idx) => ({ foodId: it.foodId, portionGrams: it.grams, sortOrder: idx })),
        });
      }
      return res;
    },
    onSuccess: () => { queryClient.invalidateQueries({ queryKey:["recipes"] }); onLogged(); }
  });

  return (
    <Sheet title={recipe.name} onClose={onClose}>
      <div className="text-[12px] text-[var(--dim)] mb-2">{recipe.note ?? ""} · toggle ingredients, adjust grams, log</div>
      <div className="space-y-2 max-h-[42vh] overflow-auto pr-1">
        {items.map((it, idx) => (
          <div key={idx} className={`rounded-[12px] border px-3 py-2 ${it.enabled ? "bg-[var(--surface)] border-[var(--border)]" : "bg-[var(--bg)] border-dashed opacity-60"}`}>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-[14px] font-[500]">
                <input type="checkbox" checked={it.enabled} onChange={()=>toggle(idx)} />
                {it.name}
              </label>
              <button onClick={()=>toggle(idx)} className="text-[11px] text-[var(--dim)]">{it.enabled ? "on" : "off"}</button>
            </div>
            {it.enabled && (
              <div className="flex items-center gap-2 mt-2 text-[12px]">
                <input type="number" value={Math.round(it.grams)} onChange={e=>updateGrams(idx, +e.target.value||0)} className="w-20 inp !py-1 !text-[12px]" /> g
                <span className="text-[var(--dim)]">{it.protein}p · {it.carbs}c · {it.fat}f · {it.calories} kcal</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-[13px] flex justify-between">
        <span>Total</span>
        <span className="font-[600]">{Math.round(totals.protein)}p · {Math.round(totals.carbs)}c · {Math.round(totals.fat)}f · {totals.calories} kcal</span>
      </div>
      {renaMode && totals.carbs > 45 && <div className="text-[11px] text-amber-700 mt-1">⚠️ High carb — {Math.round(totals.carbs)}g</div>}
      <label className="flex items-center gap-2 text-[12px] mt-3">
        <input type="checkbox" checked={saveBack} onChange={e=>setSaveBack(e.target.checked)} />
        Save changes back to recipe
      </label>
      <button disabled={active.length===0 || logMut.isPending} onClick={()=>logMut.mutate()} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[700] disabled:opacity-40">{logMut.isPending ? "Saving…" : `Log ${totals.calories} kcal`}</button>
      {logMut.isError && <div className="text-[12px] text-red-600 mt-2">Log failed.</div>}
    </Sheet>
  );
}

/* ---------- Shared UI bits (from original) ---------- */

function Ring({ value, color, size=80, label }:{value:number;color:string;size?:number;label?:string}) {
  const r = (size-12)/2;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.min(1, value));
  return (
    <div className="relative" style={{width:size, height:size}}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--ring-bg)" strokeWidth="10"/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth="10" strokeDasharray={c} strokeDashoffset={off} strokeLinecap="round" style={{transition:"stroke-dashoffset .4s"}}/>
      </svg>
      {label && <div className="absolute inset-0 grid place-items-center font-display font-[700]">{label}</div>}
    </div>
  );
}
function MiniRing({ label, v, color, val, target }:{label:string; v:number; color:string; val:string; target:string}) {
  return (
    <div>
      <Ring value={v} color={v>=1 ? "var(--success)" : color} size={58} />
      <div className="text-[11px] text-[var(--dim)] mt-1">{label}</div>
      <div className="text-[12px] font-[600]">{val}</div>
      <div className="text-[10px] text-[var(--dim)]">/ {target}</div>
    </div>
  );
}
function WeeklyStrip({ meals, targets }:{ meals: MealEntry[]; targets: Targets }) {
  const days: {date:string;hit:boolean}[] = [];
  const d0 = new Date();
  for (let i=6;i>=0;i--) {
    const d = new Date(d0); d.setDate(d0.getDate()-i);
    const ds = d.toLocaleDateString("en-CA");
    const mm = meals.filter(m=>m.date===ds);
    const tot = mm.flatMap(m=>m.foods).reduce((a,f)=>({protein:a.protein+f.protein}), {protein:0});
    days.push({date: ds.slice(5), hit: tot.protein >= targets.protein*0.9});
  }
  const hitRate = Math.round(days.filter(x=>x.hit).length / 7 * 100);
  return (
    <div className="rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-4">
      <div className="flex gap-2 justify-between text-center text-[11px]">
        {days.map(d => (
          <div key={d.date} className="flex-1">
            <div className={`w-8 h-8 mx-auto rounded-full grid place-items-center text-[11px] ${d.hit ? "bg-[var(--success)] text-white" : "bg-[var(--ring-bg)]"}`}>{d.hit ? "✓" : ""}</div>
            <div className="mt-1 text-[10px] text-[var(--dim)]">{d.date}</div>
          </div>
        ))}
      </div>
      <div className="text-[12px] text-[var(--dim)] mt-3">Protein hit rate: {hitRate}% this week</div>
    </div>
  );
}

/* Snap / Edit / Targets / Weight – copied from original with minor tweaks */

function MealItemsEditor({ items, renaMode, onChange }:{
  items: EditableItem[];
  renaMode?: boolean;
  onChange: (items: EditableItem[]) => void;
}) {
  const updateItem = (idx:number, patch: Partial<EditableItem>) => {
    onChange(items.map((it, i) => i===idx ? { ...it, ...patch } : it));
  };
  const scaleItem = (idx: number, grams: number) => {
    const it = items[idx];
    if (!it || it.grams <= 0) return;
    const ratio = grams / it.grams;
    updateItem(idx, {
      grams,
      protein: +(it.protein * ratio).toFixed(1),
      carbs: +(it.carbs * ratio).toFixed(1),
      fat: +(it.fat * ratio).toFixed(1),
      calories: Math.round(it.calories * ratio),
    });
  };
  const removeItem = (idx:number) => onChange(items.filter((_,i)=>i!==idx));
  const addItem = () => onChange([...items, { name: "Food item", grams: 100, protein: 10, carbs: 10, fat: 5, calories: 120 }]);

  return (
    <div className="space-y-2 max-h-[42vh] overflow-auto pr-1">
      {items.map((it, idx) => {
        const carbFlag = it.carbs > 25 ? "high" : it.carbs >= 10 ? "medium" : "low";
        return (
          <div key={idx} className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <input
                value={it.name}
                onChange={e=>updateItem(idx, { name: e.target.value })}
                className="bg-transparent font-[600] text-[14px] outline-none flex-1 min-w-0"
                aria-label="Food name"
              />
              <button onClick={()=>removeItem(idx)} className="text-[11px] text-[var(--dim)]" aria-label="Remove item">✕</button>
            </div>
            {renaMode && (
              <div className="text-[11px] text-[var(--dim)] mt-1">
                <span className={carbFlag === "high" ? "text-amber-600 font-[600]" : ""}>
                  carbs: {carbFlag} {carbFlag==="high" ? "⚠️" : ""}
                </span>
              </div>
            )}
            <div className="grid grid-cols-5 gap-2 mt-2 text-[11px]">
              <label className="col-span-2">g
                <input type="number" value={Math.round(it.grams)} onChange={e=>{ const g = +e.target.value||0; if(g>0) scaleItem(idx, g); }} className="inp !py-1 !text-[12px]" />
              </label>
              <label>P
                <input type="number" step="0.1" value={it.protein} onChange={e=>updateItem(idx, { protein: +e.target.value||0 })} className="inp !py-1 !text-[12px]" />
              </label>
              <label>C
                <input type="number" step="0.1" value={it.carbs} onChange={e=>updateItem(idx, { carbs: +e.target.value||0 })} className="inp !py-1 !text-[12px]" />
              </label>
              <label>F
                <input type="number" step="0.1" value={it.fat} onChange={e=>updateItem(idx, { fat: +e.target.value||0 })} className="inp !py-1 !text-[12px]" />
              </label>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--dim)] mt-1">
              <span>{Math.round(it.calories)} kcal</span>
              <div className="flex items-center gap-1">
                <button onClick={()=>scaleItem(idx, Math.max(5, it.grams-10))} className="px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)]" aria-label="Decrease portion">−10g</button>
                <button onClick={()=>scaleItem(idx, it.grams+10)} className="px-2 py-0.5 rounded bg-[var(--bg)] border border-[var(--border)]" aria-label="Increase portion">+10g</button>
              </div>
            </div>
          </div>
        );
      })}
      <button onClick={addItem} className="text-[12px] px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border)]">+ item</button>
    </div>
  );
}

function fileToBase64(file: File): Promise<{base64: string, mimeType: "image/jpeg"|"image/png"}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const comma = result.indexOf(",");
      const base64 = comma >= 0 ? result.slice(comma+1) : result;
      const mime = file.type === "image/png" ? "image/png" : "image/jpeg";
      resolve({ base64, mimeType: mime });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function SnapMealSheet({ renaMode, proteinLeft, onClose, onConfirm }:{
  renaMode: boolean;
  proteinLeft: number;
  onClose: ()=>void;
  onConfirm: (foods: LoggedFood[], note?: string)=>void;
}) {
  const [photoData, setPhotoData] = React.useState<{base64:string; mimeType:"image/jpeg"|"image/png"; previewUrl:string} | null>(null);
  const [items, setItems] = React.useState<EditableItem[]>([]);
  const [coaching, setCoaching] = React.useState<string>("");
  const [note, setNote] = React.useState("");
  const [manualMode, setManualMode] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [cameraActive, setCameraActive] = React.useState(false);
  const [cameraError, setCameraError] = React.useState<string>("");

  React.useEffect(() => {
    if (!cameraActive) return;
    let stream: MediaStream | null = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      } catch (e: any) { setCameraError(e?.message || "Camera unavailable"); setCameraActive(false); }
    })();
    return () => { stream?.getTracks().forEach(t=>t.stop()); };
  }, [cameraActive]);

  const analyze = useMutation({
    mutationFn: async (p:{base64:string; mimeType:"image/jpeg"|"image/png"}) => api.analyzeMealPhoto({ imageBase64: p.base64, mimeType: p.mimeType, renaMode }),
    onSuccess: (res) => {
      setItems(res.items.map(i => ({
        name: i.food_name, grams: i.grams_estimated, protein: i.protein_g, carbs: i.carbs_g, fat: i.fat_g, calories: i.calories,
      })));
      setCoaching(res.coaching_hint || "");
    },
    onError: () => setManualMode(true)
  });

  const handleFile = async (file: File) => {
    const { base64, mimeType } = await fileToBase64(file);
    const previewUrl = URL.createObjectURL(file);
    setPhotoData({ base64, mimeType, previewUrl });
    setCameraActive(false);
    analyze.mutate({ base64, mimeType });
  };
  const captureFrame = () => {
    const video = videoRef.current; const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const w = video.videoWidth; const h = video.videoHeight;
    if (!w || !h) return;
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    canvas.toBlob(async (blob) => { if (!blob) return; const file = new File([blob], "snap.jpg", { type: "image/jpeg" }); await handleFile(file); }, "image/jpeg", 0.9);
  };

  const totals = items.reduce((a, f) => ({ protein: a.protein + f.protein, carbs: a.carbs + f.carbs, fat: a.fat + f.fat, calories: a.calories + f.calories }), { protein: 0, carbs: 0, fat: 0, calories: 0 });
  const logMeal = useMutation({
    mutationFn: (payload: { items: { name:string; protein_g:number; carbs_g:number; fat_g:number; calories:number; grams:number }[], note?: string }) =>
      api.logMeal({ items: payload.items, note: payload.note }),
  });
  const confirm = () => {
    const foods: LoggedFood[] = items.map((it, idx) => ({ foodId: "snap-" + Date.now() + "-" + idx, name: it.name, grams: Math.round(it.grams), protein: +it.protein.toFixed(1), carbs: +it.carbs.toFixed(1), fat: +it.fat.toFixed(1), calories: Math.round(it.calories) }));
    const serverItems = foods.map(f => ({ name: f.name, protein_g: f.protein, carbs_g: f.carbs, fat_g: f.fat, calories: f.calories, grams: f.grams }));
    logMeal.mutate({ items: serverItems, note: note || (renaMode ? "Snap (Rena)" : "Snap") }, { onSettled: () => onConfirm(foods, note || (renaMode ? "Snap (Rena)" : "Snap")) });
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/50" onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-auto rounded-t-[24px] bg-[var(--bg)] pb-[calc(16px+var(--twsa-safe-area-inset-bottom))] shadow-xl">
        <div className="max-w-[520px] mx-auto px-4 pt-4 pb-3">
          <div className="flex items-center justify-between mb-3">
            <div className="font-display text-[18px] font-[600]">📷 Snap Meal</div>
            <button onClick={onClose} className="text-[13px] text-[var(--dim)]">Close</button>
          </div>
          {!photoData && (
            <div>
              {cameraActive ? (
                <div className="rounded-[18px] overflow-hidden border border-[var(--border)] bg-black relative">
                  <video ref={videoRef} className="w-full h-[46vh] object-cover bg-black" playsInline muted autoPlay />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="absolute bottom-3 left-0 right-0 flex items-center justify-center gap-3 px-3">
                    <button onClick={()=>setCameraActive(false)} className="px-3 py-2 rounded-full bg-black/60 text-white text-[12px]">Cancel</button>
                    <button onClick={captureFrame} className="px-5 py-3 rounded-full bg-white text-black font-[700] text-[14px] shadow">📷 Capture</button>
                    <button onClick={()=>fileInputRef.current?.click()} className="px-3 py-2 rounded-full bg-black/60 text-white text-[12px]">Upload</button>
                  </div>
                </div>
              ) : (
                <div className="rounded-[18px] border border-dashed border-[var(--border)] p-6 text-center bg-[var(--surface)]">
                  <div className="text-[15px] font-[600] mb-1">Log a plate in &lt;30s</div>
                  <div className="text-[12px] text-[var(--dim)] mb-3">Camera → AI macros → confirm</div>
                  {cameraError && <div className="text-[11px] text-amber-700 mb-2">{cameraError}</div>}
                  <button onClick={()=>setCameraActive(true)} className="w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[600] mb-2">Open camera</button>
                  <button onClick={()=>fileInputRef.current?.click()} className="w-full py-2.5 rounded-[14px] bg-[var(--bg)] border border-[var(--border)] text-[13px]">Upload photo instead</button>
                  <input ref={fileInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={e=>{ const f=e.target.files?.[0]; if(f) handleFile(f); e.currentTarget.value=""; }} />
                  <div className="text-[10px] text-[var(--dim)] mt-3">Photos are analyzed server-side only, not stored.{renaMode ? " Rena mode: protein-first, carb-aware." : ""}</div>
                </div>
              )}
            </div>
          )}
          {photoData && (
            <div className="space-y-3">
              <div className="flex gap-3">
                <img src={photoData.previewUrl} alt="meal" className="w-20 h-20 rounded-[12px] object-cover border border-[var(--border)]" />
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-[600]">{analyze.isPending ? "Analyzing…" : items.length ? `${items.length} items detected` : "Review your meal"}</div>
                  {analyze.isPending && <div className="text-[12px] text-[var(--dim)] mt-1">Rena is reading your plate… protein-first</div>}
                  {!analyze.isPending && items.length > 0 && (<div className="text-[12px] text-[var(--dim)] mt-1">{Math.round(totals.protein)}p · {Math.round(totals.carbs)}c · {Math.round(totals.fat)}f · {totals.calories} kcal</div>)}
                  <button onClick={()=>{ setPhotoData(null); setItems([]); setManualMode(false); }} className="text-[11px] text-[var(--dim)] underline mt-1">retake</button>
                </div>
              </div>
              {analyze.isPending && (<div className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-4 text-center text-[13px] text-[var(--dim)]">🔍 AI vision analyzing…</div>)}
              {analyze.isError && !manualMode && items.length === 0 && (
                <div className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-3 text-[13px]">
                  <div className="font-[600] mb-1">AI unavailable</div>
                  <div className="text-[var(--dim)] text-[12px] mb-2">You can still log manually from the photo.</div>
                  <button onClick={()=>{ setManualMode(true); setItems([{ name: "Food item", grams: 100, protein: 10, carbs: 10, fat: 5, calories: 120 }]); }} className="px-3 py-1.5 rounded-full bg-[var(--accent)] text-white text-[12px]">Add items manually</button>
                </div>
              )}
              {items.length > 0 && (<MealItemsEditor items={items} renaMode={renaMode} onChange={setItems} />)}
              {(items.length > 0 || manualMode) && (
                <div className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2.5 text-[13px]">
                  <div className="flex items-center justify-between"><span>Total</span><span className="font-[600]">{Math.round(totals.protein)}p · {Math.round(totals.carbs)}c · {Math.round(totals.fat)}f · {totals.calories} kcal</span></div>
                  <div className="text-[12px] text-[var(--dim)] mt-1">Protein left today: {Math.max(0, Math.round(proteinLeft - totals.protein))}g</div>
                  {renaMode && totals.carbs > 45 && (<div className="text-[11px] text-amber-700 mt-1">⚠️ High carb plate for Rena mode — {Math.round(totals.carbs)}g carbs.</div>)}
                  {coaching && <div className="text-[11px] text-[var(--dim)] mt-1 italic">{coaching}</div>}
                </div>
              )}
              <input placeholder="Meal note (optional)" value={note} onChange={e=>setNote(e.target.value)} className="w-full px-3 py-2 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[13px] outline-none" />
              <button disabled={items.length===0 || logMeal.isPending} onClick={confirm} className="w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[700] disabled:opacity-40">{logMeal.isPending ? "Saving…" : `Confirm → Log ${totals.calories ? `${totals.calories} kcal` : "meal"}`}</button>
              <div className="text-[10px] text-[var(--dim)] text-center">Images are processed for analysis only, not stored long-term.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EditMealSheet({ meal, renaMode, onClose, onSaved, onDeleted }:{
  meal: MealEntry;
  renaMode: boolean;
  onClose: ()=>void;
  onSaved: (foods: LoggedFood[], note?: string, date?: string, time?: string) => void;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [items, setItems] = React.useState<EditableItem[]>(() =>
    meal.foods.map(f => ({ name: f.name, grams: f.grams, protein: f.protein, carbs: f.carbs, fat: f.fat, calories: f.calories }))
  );
  const [note, setNote] = React.useState(meal.note ?? "");
  const [date, setDate] = React.useState(meal.date);
  const [time, setTime] = React.useState(meal.time);
  const totals = items.reduce((a, f) => ({ protein: a.protein + f.protein, carbs: a.carbs + f.carbs, fat: a.fat + f.fat, calories: a.calories + f.calories }), { protein: 0, carbs: 0, fat: 0, calories: 0 });
  const updateMut = useMutation({
    mutationFn: async () => {
      if (!meal.serverId) return { ok: true };
      return await api.updateMeal({
        mealId: meal.serverId,
        items: items.map(i => ({ name: i.name, protein_g: i.protein, carbs_g: i.carbs, fat_g: i.fat, calories: i.calories, grams: i.grams })),
        note: note || undefined, date, time,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries();
      const loggedFoods: LoggedFood[] = items.map((it, idx) => ({ foodId: meal.foods[idx]?.foodId ?? `edit-${Date.now()}-${idx}`, name: it.name, grams: it.grams, protein: it.protein, carbs: it.carbs, fat: it.fat, calories: it.calories }));
      onSaved(loggedFoods, note || undefined, date, time);
    },
  });
  const deleteMut = useMutation({
    mutationFn: async () => { if (!meal.serverId) return { ok: true }; return await api.deleteMeal({ mealId: meal.serverId }); },
    onSuccess: () => { queryClient.invalidateQueries(); onDeleted(); },
  });
  return (
    <div className="fixed inset-0 z-[60] bg-black/50" onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} className="absolute inset-x-0 bottom-0 max-h-[92vh] overflow-auto rounded-t-[24px] bg-[var(--bg)] pb-[calc(16px+var(--twsa-safe-area-inset-bottom))] shadow-xl">
        <div className="max-w-[520px] mx-auto px-4 pt-4 pb-3">
          <div className="flex items-center justify-between mb-3"><div className="font-display text-[18px] font-[600]">Edit meal</div><button onClick={onClose} className="text-[13px] text-[var(--dim)]">Close</button></div>
          <div className="grid grid-cols-2 gap-2 mb-3 text-[13px]">
            <L label="Date"><input className="inp" type="date" value={date} onChange={e=>setDate(e.target.value)} /></L>
            <L label="Time"><input className="inp" type="time" value={time} onChange={e=>setTime(e.target.value)} /></L>
          </div>
          <MealItemsEditor items={items} renaMode={renaMode} onChange={setItems} />
          <div className="rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-2.5 text-[13px] mt-3">
            <div className="flex items-center justify-between"><span>Total</span><span className="font-[600]">{Math.round(totals.protein)}p · {Math.round(totals.carbs)}c · {Math.round(totals.fat)}f · {totals.calories} kcal</span></div>
            {renaMode && totals.carbs > 45 && (<div className="text-[11px] text-amber-700 mt-1">⚠️ High carb — {Math.round(totals.carbs)}g</div>)}
          </div>
          <input placeholder="Meal note" value={note} onChange={e=>setNote(e.target.value)} className="mt-3 w-full px-3 py-2 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[13px] outline-none" />
          <button disabled={items.length===0 || updateMut.isPending} onClick={()=>updateMut.mutate()} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[700] disabled:opacity-40">{updateMut.isPending ? "Saving…" : "Save changes"}</button>
          <div className="flex items-center justify-between mt-3 text-[12px]">
            <button onClick={()=>{ if (confirm("Delete this meal?")) { deleteMut.mutate(); } }} disabled={deleteMut.isPending} className="text-red-600 underline">{deleteMut.isPending ? "Deleting…" : "Delete meal"}</button>
            <div className="text-[11px] text-[var(--dim)]">{meal.serverId ? `Server #${meal.serverId}` : "Local only"}</div>
          </div>
          {(updateMut.isError || deleteMut.isError) && (<div className="mt-2 text-[12px] text-red-600">Save failed – try again.</div>)}
        </div>
      </div>
    </div>
  );
}

function TargetsSheet({ targets, renaMode, onToggleRena, onClose, onSave }:{ targets:Targets; renaMode: boolean; onToggleRena:(v:boolean)=>void; onClose:()=>void; onSave:(t:Targets)=>void }) {
  const [t, setT] = React.useState(targets);
  const syncQ = useQuery({ queryKey: ["syncStatus"], queryFn: () => api.getSyncStatus({}) });
  return (
    <Sheet title="Daily targets" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2 text-[13px]">
        <L label="Protein g"><input className="inp" type="number" value={t.protein} onChange={e=>setT({...t, protein:+e.target.value||0})}/></L>
        <L label="Carbs g"><input className="inp" type="number" value={t.carbs} onChange={e=>setT({...t, carbs:+e.target.value||0})}/></L>
        <L label="Fat g"><input className="inp" type="number" value={t.fat} onChange={e=>setT({...t, fat:+e.target.value||0})}/></L>
        <L label="Calories"><input className="inp" type="number" value={t.calories} onChange={e=>setT({...t, calories:+e.target.value||0})}/></L>
      </div>
      <button onClick={()=>onSave(t)} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[600]">Save targets</button>
      <div className="mt-5 pt-4 border-t border-[var(--border)]">
        <div className="font-display text-[15px] font-[600] mb-2">AI Snap Meal</div>
        <label className="flex items-center justify-between rounded-[14px] bg-[var(--surface)] border border-[var(--border)] px-3 py-3">
          <div><div className="text-[14px] font-[600]">Rena mode</div><div className="text-[11px] text-[var(--dim)]">Diabetic-friendly carb callouts · protein-first coaching</div></div>
          <input type="checkbox" checked={renaMode} onChange={e=>onToggleRena(e.target.checked)} className="w-5 h-5 accent-[var(--accent)]" />
        </label>
      </div>
      <div className="mt-5 pt-4 border-t border-[var(--border)] text-[12px] text-[var(--dim)]">
        <div className="font-[600] text-[var(--text)] mb-1">Sync status</div>
        {syncQ.isPending ? "Checking…" : syncQ.data ? (
          <>✓ Synced · {syncQ.data.mealCount} meals server-side{syncQ.data.lastMealAt ? " · last " + new Date(syncQ.data.lastMealAt).toLocaleString() : ""}</>
        ) : "—"}
        <div className="text-[11px] mt-1">logMeal / updateMeal / deleteMeal all hit server first. localStorage is cache only.</div>
      </div>
    </Sheet>
  );
}

function WeightSheet({ weights, onClose, onSave }:{ weights:{date:string;weight:number;unit:"lbs"|"kg"}[]; onClose:()=>void; onSave:(w:{date:string;weight:number;unit:"lbs"|"kg"})=>void }) {
  const [date,setDate]=React.useState(todayStr());
  const [weight,setWeight]=React.useState("");
  const [unit,setUnit]=React.useState<"lbs"|"kg">("lbs");
  return (
    <Sheet title="Log weight" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2 text-[13px]">
        <L label="Date"><input className="inp" type="date" value={date} onChange={e=>setDate(e.target.value)}/></L>
        <L label="Weight"><input className="inp" type="number" value={weight} onChange={e=>setWeight(e.target.value)}/></L>
        <L label="Unit"><select className="inp" value={unit} onChange={e=>setUnit(e.target.value as any)}><option value="lbs">lbs</option><option value="kg">kg</option></select></L>
      </div>
      <button disabled={!weight} onClick={()=>onSave({date, weight:+weight, unit})} className="mt-3 w-full py-3 rounded-[14px] bg-[var(--accent)] text-white font-[600] disabled:opacity-40">Save</button>
      {weights.length>0 && <div className="text-[11px] text-[var(--dim)] mt-2">History: {weights.slice(-5).map(w=>`${w.date} ${w.weight}${w.unit}`).join(" · ")}</div>}
    </Sheet>
  );
}

function Sheet({ title, children, onClose }:{ title:string; children:React.ReactNode; onClose:()=>void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40" onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} className="absolute inset-x-0 bottom-0 max-h-[84vh] overflow-auto rounded-t-[24px] bg-[var(--bg)] pb-[calc(16px+var(--twsa-safe-area-inset-bottom))] shadow-xl">
        <div className="max-w-[520px] mx-auto px-4 pt-4 pb-2">
          <div className="flex items-center justify-between mb-3">
            <div className="font-display text-[18px] font-[600]">{title}</div>
            <button onClick={onClose} className="text-[13px] text-[var(--dim)]">Close</button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}
function L({label, children}:{label:string; children:React.ReactNode}) {
  return <label className="block"><div className="text-[11px] text-[var(--dim)] mb-1">{label}</div>{children}</label>;
}
function calcStreak(meals: MealEntry[], targets: Targets) {
  const byDate = new Map<string, number>();
  for (const m of meals) {
    const p = m.foods.reduce((a,f)=>a+f.protein,0);
    byDate.set(m.date, (byDate.get(m.date) ?? 0) + p);
  }
  let streak = 0;
  const d = new Date();
  while (true) {
    const ds = d.toLocaleDateString("en-CA");
    const prot = byDate.get(ds) ?? 0;
    if (prot >= targets.protein * 0.9) { streak++; d.setDate(d.getDate()-1); }
    else break;
    if (streak > 365) break;
  }
  return streak;
}
const style = document.createElement("style");
style.textContent = `.inp{width:100%;padding:.6rem .75rem;border-radius:12px;background:var(--surface);border:1px solid var(--border);outline:none}`;
if (!document.getElementById("macro-inp-style")) { style.id="macro-inp-style"; document.head.appendChild(style); }
