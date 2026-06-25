// App controller — loads the library + saved state, renders the week, and wires
// up regenerate / swap / dislike / shopping list / snacks. State (dislikes +
// the saved week) is persisted to disk via the Python server's /api/state.

import {
  DAYS,
  SLOTS,
  TARGETS,
  WIFE_PORTION,
  generateWeek,
  swapMeal,
  dayTotals,
  dayStatus,
} from "./planner.js";
import { consolidate, krogerExport } from "./shopping.js";
import { SNACKS, SNACK_INTRO } from "./snacks.js";

const EQUIP_LABEL = { stovetop: "Stovetop", oven: "Oven", airfryer: "Air fryer", smoker: "Smoker" };
const EQUIP_ICON = { stovetop: "🍳", oven: "🔥", airfryer: "🌀", smoker: "🪵" };
const CUISINE_LABEL = {
  italian: "Italian",
  mexican: "Mexican",
  asian: "Asian",
  "american-bbq": "American BBQ",
  mediterranean: "Mediterranean",
  indian: "Indian",
  korean: "Korean",
  caribbean: "Caribbean",
  thai: "Thai",
  "middle-eastern": "Middle Eastern",
  cajun: "Cajun/Creole",
};

const state = {
  library: [],
  byId: new Map(),
  dislikes: [],
  week: null,
};

// ---- persistence -----------------------------------------------------------

async function loadAll() {
  const [recipes, saved] = await Promise.all([
    fetch("/api/recipes").then((r) => r.json()),
    fetch("/api/state").then((r) => r.json()),
  ]);
  state.library = recipes;
  state.byId = new Map(recipes.map((r) => [r.id, r]));
  state.dislikes = saved.dislikes || [];
  state.week = saved.savedWeek || null;
}

async function persist() {
  await fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dislikes: state.dislikes, savedWeek: state.week }),
  });
}

// A saved week can reference a now-disliked or missing recipe. Repair any such
// slot in place so the view always shows valid, allowed meals.
function repairWeek() {
  if (!state.week) return;
  let changed = false;
  state.week.forEach((day, di) => {
    SLOTS.forEach((slot) => {
      const id = day.meals[slot];
      const bad = !id || !state.byId.has(id) || state.dislikes.includes(id);
      if (bad) {
        const repl = swapMeal(state.week, di, slot, state.library, state);
        day.meals[slot] = repl;
        changed = true;
      }
    });
  });
  return changed;
}

// ---- rendering -------------------------------------------------------------

const fmt = (n) => Math.round(n);

function mealMarkup(day, slot, dayIndex) {
  const id = day.meals[slot];
  const r = id ? state.byId.get(id) : null;
  if (!r) {
    return `<div class="meal">
      <div class="meal-top"><div><span class="meal-slot">${slot}</span>
      <div class="meal-title" style="color:var(--ink-3)">No recipe available</div></div></div>
      <div class="meal-actions">
        <button class="btn-mini swap" data-act="swap" data-day="${dayIndex}" data-slot="${slot}">Try again</button>
      </div></div>`;
  }
  const m = r.macrosPerServing;
  const equip = (r.equipment && r.equipment[0]) || "stovetop";
  const wifeCal = fmt(m.calories * WIFE_PORTION);
  const wifeP = fmt(m.protein * WIFE_PORTION);
  const hasTomato = (r.ingredients || []).some((i) => (i.item || "").toLowerCase().includes("tomato"));
  const tomatoNote = hasTomato ? " · leave tomato off her plate" : "";
  return `<div class="meal">
    <div class="meal-top">
      <div>
        <span class="meal-slot">${slot}</span>
        <div class="meal-title">${r.title}</div>
        <div class="meal-badges">
          <span class="chip cuisine">${CUISINE_LABEL[r.cuisine] || r.cuisine}</span>
          <span class="chip equip">${EQUIP_ICON[equip] || ""} ${EQUIP_LABEL[equip] || equip}</span>
          <span class="chip">${r.prepTimeMinutes} min</span>
        </div>
      </div>
    </div>
    <div class="macros">
      <span class="cal">${fmt(m.calories)} cal</span>
      <span><b>${fmt(m.protein)}g</b> protein</span>
      <span>${fmt(m.carbs)}g carbs</span>
      <span>${fmt(m.fat)}g fat</span>
    </div>
    <div class="wife-note">For your wife: ~${Math.round(WIFE_PORTION * 100)}% portion (≈${wifeCal} cal, ${wifeP}g protein)${tomatoNote}</div>
    <div class="meal-actions">
      <button class="btn-mini swap" data-act="swap" data-day="${dayIndex}" data-slot="${slot}">↻ Swap</button>
      <button class="btn-mini dislike" data-act="dislike" data-day="${dayIndex}" data-slot="${slot}">✕ Dislike</button>
    </div>
  </div>`;
}

function dayMarkup(day, dayIndex) {
  const total = dayTotals(day, state.byId);
  const st = dayStatus(total);
  const calClass = st.calStatus === "ok" ? "" : st.calStatus;
  const pClass = st.proteinStatus === "ok" ? "" : st.proteinStatus;
  return `<section class="day">
    <div class="day-head">
      <span class="day-name">${day.name}</span>
      <span class="day-badge ${day.dayType === "weekend" ? "weekend" : ""}">${
    day.dayType === "weekend" ? "Weekend" : "Weeknight"
  }</span>
    </div>
    <div class="day-card">
      ${mealMarkup(day, "lunch", dayIndex)}
      ${mealMarkup(day, "dinner", dayIndex)}
      <div class="day-total">
        <span class="label">Daily total</span>
        <span class="stat ${calClass}"><span class="dot"></span><span class="val">${fmt(
    total.calories
  )}</span> cal</span>
        <span class="stat ${pClass}"><span class="dot"></span><span class="val">${fmt(
    total.protein
  )}g</span> protein</span>
      </div>
    </div>
  </section>`;
}

function renderWeek() {
  const view = document.getElementById("weekView");
  if (!state.week) {
    view.innerHTML = `<div class="placeholder">No week yet.</div>`;
    return;
  }
  view.innerHTML = state.week.map((d, i) => dayMarkup(d, i)).join("");
}

function renderBanner() {
  const el = document.getElementById("targetBanner");
  el.innerHTML = `
    <span>🎯 Daily target: <b>${TARGETS.dailyCalMin}–${TARGETS.dailyCalMax} cal</b> · <b>${TARGETS.dailyProteinMin}–${TARGETS.dailyProteinMax}g protein</b></span>
    <span>🍽️ Two meals a day, ~${TARGETS.mealCalMin}–${TARGETS.mealCalMax} cal each</span>`;
}

// ---- shopping list ---------------------------------------------------------

function renderShopping() {
  const body = document.getElementById("shopBody");
  if (!state.week) {
    body.innerHTML = `<div class="placeholder">Generate a week first.</div>`;
    return;
  }
  const { byAisle, orderedAisles } = consolidate(state.week, state.byId);
  body.innerHTML = orderedAisles
    .map(
      (aisle) => `<div class="aisle">
      <div class="aisle-name">${aisle}</div>
      <div class="aisle-card">
        ${byAisle[aisle]
          .map((it) => {
            const qty = it.quantity > 0 ? `${Math.round(it.quantity * 100) / 100} ${it.unit}`.trim() : "";
            return `<div class="aisle-item"><span class="qty">${qty}</span><span>${it.item}</span></div>`;
          })
          .join("")}
      </div>
    </div>`
    )
    .join("");
}

function renderSnacks() {
  const body = document.getElementById("snackBody");
  body.innerHTML =
    `<p class="snack-intro">${SNACK_INTRO}</p>` +
    `<div class="snack-card">` +
    SNACKS.map(
      (s) => `<div class="snack">
        <div class="snack-title">${s.title}</div>
        <span class="snack-tag">${s.tag}</span>
        <div class="snack-desc">${s.desc}</div>
        <div class="snack-macros">≈ <b>${s.macros.calories} cal</b> · <b>${s.macros.protein}g</b> protein · ${s.macros.carbs}g carbs · ${s.macros.fat}g fat</div>
      </div>`
    ).join("") +
    `</div>`;
}

// ---- actions ---------------------------------------------------------------

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => (t.hidden = true), 1900);
}

async function regenerate() {
  state.week = generateWeek(state.library, state);
  renderWeek();
  await persist();
  toast("Fresh week generated");
}

async function handleSwap(dayIndex, slot) {
  const repl = swapMeal(state.week, dayIndex, slot, state.library, state);
  if (!repl) {
    toast("No other recipe fits that slot");
    return;
  }
  state.week[dayIndex].meals[slot] = repl;
  renderWeek();
  await persist();
}

async function handleDislike(dayIndex, slot) {
  const id = state.week[dayIndex].meals[slot];
  if (id && !state.dislikes.includes(id)) state.dislikes.push(id);
  const repl = swapMeal(state.week, dayIndex, slot, state.library, state);
  state.week[dayIndex].meals[slot] = repl;
  renderWeek();
  await persist();
  toast("Won't suggest that again");
}

function openSheet(id) {
  document.getElementById(id).hidden = false;
}
function closeSheet(id) {
  document.getElementById(id).hidden = true;
}

function wireEvents() {
  document.getElementById("regenBtn").addEventListener("click", regenerate);

  document.getElementById("shopBtn").addEventListener("click", () => {
    renderShopping();
    openSheet("shopSheet");
  });
  document.getElementById("closeShopBtn").addEventListener("click", () => closeSheet("shopSheet"));

  document.getElementById("snackBtn").addEventListener("click", () => {
    renderSnacks();
    openSheet("snackSheet");
  });
  document.getElementById("closeSnackBtn").addEventListener("click", () => closeSheet("snackSheet"));

  // close a sheet by tapping the dimmed backdrop
  document.querySelectorAll(".sheet-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.hidden = true;
    });
  });

  document.getElementById("copyKrogerBtn").addEventListener("click", async () => {
    const text = krogerExport(state.week, state.byId);
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied — paste into Kroger.com");
    } catch {
      // clipboard may be blocked; fall back to a prompt
      window.prompt("Copy your shopping list:", text);
    }
  });

  // delegated meal actions (swap / dislike)
  document.getElementById("weekView").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    const dayIndex = Number(btn.dataset.day);
    const slot = btn.dataset.slot;
    if (btn.dataset.act === "swap") handleSwap(dayIndex, slot);
    else if (btn.dataset.act === "dislike") handleDislike(dayIndex, slot);
  });
}

// ---- boot ------------------------------------------------------------------

async function main() {
  renderBanner();
  await loadAll();
  if (!state.library.length) {
    document.getElementById("weekView").innerHTML =
      `<div class="placeholder">No recipes found. Make sure data/recipes.json is present.</div>`;
    return;
  }
  if (!state.week) {
    state.week = generateWeek(state.library, state);
    await persist();
  } else if (repairWeek()) {
    await persist();
  }
  renderWeek();
  wireEvents();
}

main();
