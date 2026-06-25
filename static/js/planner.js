// Planner logic — pure functions over the recipe library.
// Fills 7 days x 2 slots (lunch, dinner) = 14 meals, respecting day-type rules,
// dislikes, cuisine/equipment spread, lunch bias, and the per-meal macro band.

export const DAYS = [
  { name: "Monday", dayType: "weeknight" },
  { name: "Tuesday", dayType: "weeknight" },
  { name: "Wednesday", dayType: "weeknight" },
  { name: "Thursday", dayType: "weeknight" },
  { name: "Friday", dayType: "weeknight" },
  { name: "Saturday", dayType: "weekend" },
  { name: "Sunday", dayType: "weekend" },
];

export const SLOTS = ["lunch", "dinner"];

export const TARGETS = {
  dailyCalMin: 1700,
  dailyCalMax: 1800,
  dailyProteinMin: 130,
  dailyProteinMax: 150,
  mealCalMin: 850,
  mealCalMax: 900,
  mealProteinMin: 65,
  mealProteinMax: 75,
  weeknightMaxMinutes: 45,
};

// The wife eats the same dishes at a slightly smaller portion.
export const WIFE_PORTION = 0.8;

// ---- eligibility -----------------------------------------------------------

// Is a recipe allowed on a given day-type? Weeknights exclude long cooks
// (anything over the weeknight window OR explicitly dayType "weekend").
// Quick smokes pass because their prepTimeMinutes fits the window.
export function isEligibleForDay(recipe, dayType, dislikes) {
  if (dislikes.includes(recipe.id)) return false;
  if (dayType === "weekend") return true;
  if (recipe.dayType === "weekend") return false;
  return recipe.prepTimeMinutes <= TARGETS.weeknightMaxMinutes;
}

// ---- small helpers ---------------------------------------------------------

function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function mealEquipment(recipe) {
  return (recipe.equipment && recipe.equipment[0]) || "stovetop";
}

// Best-guess main protein, so the planner can avoid stacking (e.g.) four shrimp
// meals in a row. Scans ingredient text for the first protein keyword.
const PROTEIN_KEYS = [
  "shrimp", "salmon", "cod", "catfish", "tilapia", "fish", "tuna",
  "chicken", "turkey", "beef", "steak", "sirloin", "brisket", "pork",
  "sausage", "bratwurst", "tofu", "paneer", "egg",
];
function mealProtein(recipe) {
  const blob = (recipe.ingredients || [])
    .map((i) => (i.item || "").toLowerCase())
    .join(" ");
  for (const key of PROTEIN_KEYS) {
    if (blob.includes(key)) {
      // group the various beef/fish words into one bucket each
      if (["steak", "sirloin", "brisket"].includes(key)) return "beef";
      if (["cod", "catfish", "tilapia", "fish", "tuna"].includes(key)) return "fish";
      if (key === "bratwurst") return "sausage";
      return key;
    }
  }
  return "other";
}

// Score a candidate for a slot given what's already been scheduled.
// `context` carries the recently-placed meals (most recent first) and the set
// of cuisines already used this week, so we can spread methods and cuisines.
function scoreCandidate(recipe, slot, context) {
  let score = Math.random() * 1.5; // jitter so regenerate varies

  const recent = context.recent; // array of recipes, most-recent first
  const eq = mealEquipment(recipe);

  // method spread: penalize repeating equipment near previous meals
  if (recent[0] && mealEquipment(recent[0]) === eq) score -= 3;
  if (recent[1] && mealEquipment(recent[1]) === eq) score -= 1;

  // cuisine spread
  if (recent[0] && recent[0].cuisine === recipe.cuisine) score -= 2;
  if (recent[1] && recent[1].cuisine === recipe.cuisine) score -= 1;
  if (!context.usedCuisines.has(recipe.cuisine)) score += 1.2;

  // protein spread: avoid stacking the same main protein in nearby meals
  const protein = mealProtein(recipe);
  if (recent[0] && mealProtein(recent[0]) === protein) score -= 2;
  if (recent[1] && mealProtein(recent[1]) === protein) score -= 1;

  // lunch bias: favor quick methods and shorter prep at midday
  if (slot === "lunch") {
    if (eq === "airfryer" || eq === "stovetop") score += 1;
    score += Math.max(0, (45 - recipe.prepTimeMinutes) / 45);
  }

  // gentle pull toward the per-meal macro band
  const cal = recipe.macrosPerServing.calories;
  if (cal >= TARGETS.mealCalMin && cal <= TARGETS.mealCalMax) score += 0.5;
  const protein = recipe.macrosPerServing.protein;
  if (protein >= TARGETS.mealProteinMin && protein <= TARGETS.mealProteinMax) score += 0.5;

  return score;
}

function pickBest(candidates, slot, context) {
  if (candidates.length === 0) return null;
  let best = null;
  let bestScore = -Infinity;
  for (const r of candidates) {
    const s = scoreCandidate(r, slot, context);
    if (s > bestScore) {
      bestScore = s;
      best = r;
    }
  }
  return best;
}

// ---- week generation -------------------------------------------------------

// Returns a week: [{ name, dayType, meals: { lunch: id, dinner: id } }, ...]
export function generateWeek(library, state) {
  const dislikes = (state && state.dislikes) || [];
  const used = new Set();
  const context = { recent: [], usedCuisines: new Set() };
  const week = DAYS.map((d) => ({ name: d.name, dayType: d.dayType, meals: {} }));

  for (let di = 0; di < week.length; di++) {
    const day = week[di];
    for (const slot of SLOTS) {
      const pool = shuffled(library).filter(
        (r) => !used.has(r.id) && isEligibleForDay(r, day.dayType, dislikes)
      );
      const choice = pickBest(pool, slot, context);
      if (!choice) {
        day.meals[slot] = null;
        continue;
      }
      day.meals[slot] = choice.id;
      used.add(choice.id);
      context.recent.unshift(choice);
      context.recent = context.recent.slice(0, 3);
      context.usedCuisines.add(choice.cuisine);
    }
  }
  return week;
}

// Find a replacement for one slot that fits the same day, isn't disliked, and
// isn't already used elsewhere in the week. Returns a recipe id or null.
export function swapMeal(week, dayIndex, slot, library, state) {
  const dislikes = (state && state.dislikes) || [];
  const day = week[dayIndex];
  const current = day.meals[slot];

  const usedElsewhere = new Set();
  week.forEach((d, di) =>
    SLOTS.forEach((s) => {
      if (di === dayIndex && s === slot) return;
      if (d.meals[s]) usedElsewhere.add(d.meals[s]);
    })
  );

  const byId = new Map(library.map((r) => [r.id, r]));
  const recent = [];
  const prevSlot = slot === "dinner" ? "lunch" : null;
  if (prevSlot && day.meals[prevSlot]) recent.push(byId.get(day.meals[prevSlot]));
  if (dayIndex > 0) {
    const prevDay = week[dayIndex - 1];
    if (prevDay.meals.dinner) recent.push(byId.get(prevDay.meals.dinner));
  }
  const usedCuisines = new Set(
    week.flatMap((d) => SLOTS.map((s) => d.meals[s]))
      .filter(Boolean)
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((r) => r.cuisine)
  );

  const pool = shuffled(library).filter(
    (r) =>
      r.id !== current &&
      !usedElsewhere.has(r.id) &&
      isEligibleForDay(r, day.dayType, dislikes)
  );
  const choice = pickBest(pool, slot, { recent: recent.filter(Boolean), usedCuisines });
  return choice ? choice.id : null;
}

// ---- macro roll-ups --------------------------------------------------------

export function dayTotals(day, byId) {
  const total = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const slot of SLOTS) {
    const r = day.meals[slot] ? byId.get(day.meals[slot]) : null;
    if (!r) continue;
    total.calories += r.macrosPerServing.calories;
    total.protein += r.macrosPerServing.protein;
    total.carbs += r.macrosPerServing.carbs;
    total.fat += r.macrosPerServing.fat;
  }
  return total;
}

// Classify a day's totals against Tom's daily target. Returns
// { calStatus, proteinStatus } each one of "ok" | "under" | "over".
export function dayStatus(total) {
  const cal =
    total.calories < TARGETS.dailyCalMin
      ? "under"
      : total.calories > TARGETS.dailyCalMax
      ? "over"
      : "ok";
  const protein =
    total.protein < TARGETS.dailyProteinMin
      ? "under"
      : total.protein > TARGETS.dailyProteinMax
      ? "over"
      : "ok";
  return { calStatus: cal, proteinStatus: protein };
}
