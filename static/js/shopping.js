// Shopping list — consolidate ingredients across the week's meals, normalize
// units, group by grocery aisle, and produce a Kroger-ready copy-paste export.

import { SLOTS } from "./planner.js";

// Map a raw unit to a canonical base + multiplier so we can sum like with like.
// Families that can't be reconciled (grams vs ounces, cups vs tbsp) stay apart.
const UNIT_MAP = {
  tsp: { base: "tbsp", factor: 1 / 3 },
  teaspoon: { base: "tbsp", factor: 1 / 3 },
  tbsp: { base: "tbsp", factor: 1 },
  tablespoon: { base: "tbsp", factor: 1 },
  oz: { base: "oz", factor: 1 },
  ounce: { base: "oz", factor: 1 },
  ounces: { base: "oz", factor: 1 },
  lb: { base: "oz", factor: 16 },
  lbs: { base: "oz", factor: 16 },
  pound: { base: "oz", factor: 16 },
  pounds: { base: "oz", factor: 16 },
  g: { base: "g", factor: 1 },
  gram: { base: "g", factor: 1 },
  grams: { base: "g", factor: 1 },
  cup: { base: "cup", factor: 1 },
  cups: { base: "cup", factor: 1 },
  clove: { base: "clove", factor: 1 },
  cloves: { base: "clove", factor: 1 },
  can: { base: "can", factor: 1 },
  cans: { base: "can", factor: 1 },
  whole: { base: "whole", factor: 1 },
  "": { base: "", factor: 1 },
};

const AISLES = [
  "Produce",
  "Meat & Seafood",
  "Dairy & Eggs",
  "Bakery",
  "Frozen",
  "Pantry & Canned",
  "Spices & Condiments",
  "Other",
];

const AISLE_KEYWORDS = [
  ["Meat & Seafood", ["chicken", "beef", "pork", "steak", "brisket", "rib", "bacon", "sausage", "brat", "turkey", "shrimp", "salmon", "fish", "cod", "tilapia", "ground ", "chuck", "loin", "thigh", "breast", "carnitas", "chorizo", "tenderloin"]],
  ["Dairy & Eggs", ["egg", "milk", "cheese", "parmesan", "mozzarella", "cheddar", "cream", "butter", "yogurt", "sour cream", "cotija", "ricotta", "half-and-half", "half and half"]],
  ["Bakery", ["tortilla", "bread", "bun", "roll", "naan", "pita", "baguette"]],
  ["Frozen", ["frozen", "edamame", "peas"]],
  ["Produce", ["onion", "garlic", "pepper", "bell", "poblano", "jalape", "broccoli", "zucchini", "spinach", "lettuce", "cabbage", "carrot", "cilantro", "lime", "lemon", "avocado", "scallion", "green onion", "ginger", "bok choy", "snap pea", "green bean", "brussels", "corn", "cauliflower", "asparagus", "kale", "tomatillo", "shallot", "basil", "parsley", "potato", "slaw", "banana", "berries", "blueberr", "pineapple"]],
  ["Spices & Condiments", ["salt", "pepper", "cumin", "paprika", "oregano", "chili powder", "chile powder", "garlic powder", "onion powder", "soy", "tamari", "sesame oil", "olive oil", "oil", "vinegar", "sauce", "mustard", "rub", "spice", "seasoning", "honey", "sriracha", "hoisin", "fish sauce", "broth", "stock", "wine", "cornstarch", "sugar", "pesto", "mayo", "mayonnaise", "taco seasoning", "five-spice", "cayenne", "red pepper flake"]],
  ["Pantry & Canned", ["rice", "pasta", "bean", "noodle", "flour", "quinoa", "panko", "breadcrumb", "tomato paste", "can ", "canned", "chickpea", "lentil", "couscous", "tortilla chip", "oats", "chia", "protein powder", "whey", "walnut", "almonds", "peanut butter"]],
];

function categorize(item) {
  const name = item.toLowerCase();
  for (const [aisle, words] of AISLE_KEYWORDS) {
    if (words.some((w) => name.includes(w))) return aisle;
  }
  return "Other";
}

function normItem(item) {
  return item.trim().toLowerCase();
}

function fmtQty(n) {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}

// Consolidate ingredients across all chosen meals in the week.
// Returns { aisle: [ { item, quantity, unit }, ... ], ... } plus an ordered
// list of aisles that actually have items.
export function consolidate(week, byId, snackById) {
  const bucket = new Map(); // key -> { item, base, qty }
  const addIngredients = (ings) => {
    for (const ing of ings) {
      const unitKey = (ing.unit || "").toLowerCase();
      const conv = UNIT_MAP[unitKey] || { base: unitKey, factor: 1 };
      const base = conv.base;
      const qty = (Number(ing.quantity) || 0) * conv.factor;
      const key = normItem(ing.item) + "|" + base;
      if (!bucket.has(key)) bucket.set(key, { item: ing.item.trim(), base, qty: 0 });
      bucket.get(key).qty += qty;
    }
  };
  for (const day of week) {
    for (const slot of SLOTS) {
      const r = day.meals[slot] ? byId.get(day.meals[slot]) : null;
      if (r) addIngredients(r.ingredients);
    }
    for (const sid of day.snacks || []) {
      const s = snackById && snackById.get(sid);
      if (s) addIngredients(s.ingredients);
    }
  }

  const byAisle = {};
  for (const { item, base, qty } of bucket.values()) {
    const aisle = categorize(item);
    if (!byAisle[aisle]) byAisle[aisle] = [];
    byAisle[aisle].push({ item, unit: base, quantity: qty });
  }
  for (const aisle of Object.keys(byAisle)) {
    byAisle[aisle].sort((a, b) => a.item.localeCompare(b.item));
  }
  const orderedAisles = AISLES.filter((a) => byAisle[a] && byAisle[a].length);
  return { byAisle, orderedAisles };
}

function lineFor(entry) {
  const qty = entry.quantity > 0 ? fmtQty(entry.quantity) : "";
  const unit = entry.unit || "";
  const amount = [qty, unit].filter(Boolean).join(" ");
  return amount ? `${amount} ${entry.item}` : entry.item;
}

// Plain text, aisle-grouped, ready to paste into Kroger.com's search/list.
export function krogerExport(week, byId, snackById) {
  const { byAisle, orderedAisles } = consolidate(week, byId, snackById);
  const lines = ["MEAL PLANNER — SHOPPING LIST", ""];
  for (const aisle of orderedAisles) {
    lines.push(aisle.toUpperCase());
    for (const entry of byAisle[aisle]) {
      lines.push("  - " + lineFor(entry));
    }
    lines.push("");
  }
  return lines.join("\n").trim() + "\n";
}

export { lineFor };
