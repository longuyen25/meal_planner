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
  distinctCooks,
} from "./planner.js";
import { consolidate, krogerExport } from "./shopping.js";
import { SNACKS, SNACK_INTRO, SNACK_BY_ID } from "./snacks.js";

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
  discover: null, // lazily loaded list from TheMealDB
};

const DISCOVER_LIMIT = 120; // cap rendered cards; search narrows the list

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

  const isLeftover = slot === "lunch" && day.lunchKind === "leftover";
  const fromName =
    isLeftover && day.lunchFrom != null && state.week[day.lunchFrom]
      ? state.week[day.lunchFrom].name
      : null;
  const slotLabel = isLeftover ? "Lunch · Leftovers" : slot;
  const leftoverChip = isLeftover
    ? `<span class="chip leftover">♻ from ${fromName}'s dinner</span>`
    : "";
  const swapLabel = isLeftover ? "↻ Cook fresh" : "↻ Swap";

  return `<div class="meal${isLeftover ? " leftover-meal" : ""}">
    <div class="meal-top">
      <div>
        <span class="meal-slot">${slotLabel}</span>
        <div class="meal-title">${r.title}</div>
        <div class="meal-badges">
          <span class="chip cuisine">${CUISINE_LABEL[r.cuisine] || r.cuisine}</span>
          <span class="chip equip">${EQUIP_ICON[equip] || ""} ${EQUIP_LABEL[equip] || equip}</span>
          <span class="chip">${r.prepTimeMinutes} min</span>
          ${leftoverChip}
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
      <button class="btn-mini recipe" data-act="recipe" data-id="${r.id}">📖 Recipe</button>
      <button class="btn-mini swap" data-act="swap" data-day="${dayIndex}" data-slot="${slot}">${swapLabel}</button>
      <button class="btn-mini dislike" data-act="dislike" data-day="${dayIndex}" data-slot="${slot}">✕ Dislike</button>
    </div>
  </div>`;
}

function snackRowMarkup(day, dayIndex) {
  const snacks = day.snacks || [];
  if (!snacks.length) return "";
  const items = snacks
    .map((sid, si) => {
      const s = SNACK_BY_ID.get(sid);
      if (!s) return "";
      return `<div class="day-snack">
        <span class="day-snack-name">🥨 ${s.title}</span>
        <span class="day-snack-macros">${s.macros.calories} cal · ${s.macros.protein}g</span>
        <button class="day-snack-x" data-act="removesnack" data-day="${dayIndex}" data-si="${si}" aria-label="Remove snack">✕</button>
      </div>`;
    })
    .join("");
  return `<div class="day-snacks">${items}</div>`;
}

function dayMarkup(day, dayIndex) {
  const total = dayTotals(day, state.byId, SNACK_BY_ID);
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
      ${snackRowMarkup(day, dayIndex)}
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
  const cooks = distinctCooks(state.week);
  const leftovers = state.week.filter((d) => d.lunchKind === "leftover").length;
  const summary = `<div class="week-summary">
    🧑‍🍳 <b>${cooks} dishes</b> to cook this week
    <span class="dot-sep">·</span>
    ♻ <b>${leftovers} lunches</b> are leftovers — cook those dinners as a double batch to save money &amp; time
  </div>`;
  view.innerHTML = summary + state.week.map((d, i) => dayMarkup(d, i)).join("");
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
  const { byAisle, orderedAisles } = consolidate(state.week, state.byId, SNACK_BY_ID);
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

const DAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];

function renderSnacks() {
  const body = document.getElementById("snackBody");
  const dayBtns = (snackId) =>
    (state.week || [])
      .map(
        (d, di) =>
          `<button class="snack-day-btn" data-act="addsnack" data-snack="${snackId}" data-day="${di}" title="Add to ${d.name}">${DAY_INITIALS[di]}</button>`
      )
      .join("");
  body.innerHTML =
    `<p class="snack-intro">${SNACK_INTRO}</p>` +
    `<div class="snack-card">` +
    SNACKS.map(
      (s) => `<div class="snack">
        <div class="snack-title">${s.title}</div>
        <span class="snack-tag">${s.tag}</span>
        <div class="snack-desc">${s.desc}</div>
        <div class="snack-macros">≈ <b>${s.macros.calories} cal</b> · <b>${s.macros.protein}g</b> protein · ${s.macros.carbs}g carbs · ${s.macros.fat}g fat</div>
        <div class="snack-add"><span class="snack-add-label">Add to day:</span>${dayBtns(s.id)}</div>
      </div>`
    ).join("") +
    `</div>`;
}

// ---- recipe detail ---------------------------------------------------------

function fmtQty(n) {
  // tidy fractions for common quantities
  const map = { 0.25: "¼", 0.5: "½", 0.75: "¾", 0.33: "⅓", 0.67: "⅔" };
  const whole = Math.floor(n);
  const frac = Math.round((n - whole) * 100) / 100;
  if (map[frac]) return (whole ? whole + " " : "") + map[frac];
  return String(Math.round(n * 100) / 100);
}

function ingredientLine(ing) {
  const qty = ing.quantity > 0 ? fmtQty(ing.quantity) : "";
  const unit = ing.unit || "";
  const amount = [qty, unit].filter(Boolean).join(" ");
  return amount ? `<b>${amount}</b> ${escapeHtml(ing.item)}` : escapeHtml(ing.item);
}

function openRecipe(id) {
  const r = state.byId.get(id);
  if (!r) return;
  document.getElementById("recipeTitle").textContent = r.title;
  const m = r.macrosPerServing;
  const equip = (r.equipment && r.equipment[0]) || "stovetop";
  const ings = r.ingredients.map((i) => `<li>${ingredientLine(i)}</li>`).join("");
  const steps = r.instructions.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  document.getElementById("recipeBody").innerHTML = `
    <div class="recipe-badges">
      <span class="chip cuisine">${CUISINE_LABEL[r.cuisine] || r.cuisine}</span>
      <span class="chip equip">${EQUIP_ICON[equip] || ""} ${EQUIP_LABEL[equip] || equip}</span>
      <span class="chip">${r.prepTimeMinutes} min</span>
      <span class="chip">serves ${r.servings}</span>
    </div>
    <div class="recipe-macros">
      <span><b>${fmt(m.calories)}</b> cal</span>
      <span><b>${fmt(m.protein)}g</b> protein</span>
      <span><b>${fmt(m.carbs)}g</b> carbs</span>
      <span><b>${fmt(m.fat)}g</b> fat</span>
      <span class="recipe-macros-note">per serving</span>
    </div>
    <h4>Ingredients</h4>
    <ul class="recipe-ings">${ings}</ul>
    <h4>Instructions</h4>
    <ol class="recipe-steps">${steps}</ol>
    <p class="recipe-foot">Cook for two. For days marked ♻ leftovers, make a double batch and save half for tomorrow's lunch.</p>`;
  openSheet("recipeSheet");
}

// ---- discover (TheMealDB browse pool) --------------------------------------

function escapeHtml(s) {
  return (s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function discoverCard(r) {
  const badge = CUISINE_LABEL[r.cuisine] || r.area || "International";
  const ings = r.ingredients
    .map((i) => `<li>${[escapeHtml(i.measure), escapeHtml(i.item)].filter(Boolean).join(" ")}</li>`)
    .join("");
  const steps = r.instructions.map((s) => `<li>${escapeHtml(s)}</li>`).join("");
  const link = r.sourceUrl
    ? `<a class="discover-link" href="${escapeHtml(r.sourceUrl)}" target="_blank" rel="noopener">Open original ↗</a>`
    : "";
  return `<details class="discover-card">
    <summary>
      <img class="discover-thumb" loading="lazy" src="${escapeHtml(r.thumb)}" alt="" />
      <span class="discover-meta">
        <span class="discover-title">${escapeHtml(r.title)}</span>
        <span class="meal-badges">
          <span class="chip cuisine">${escapeHtml(badge)}</span>
          ${r.category ? `<span class="chip">${escapeHtml(r.category)}</span>` : ""}
        </span>
      </span>
    </summary>
    <div class="discover-detail">
      <h4>Ingredients</h4><ul class="discover-ings">${ings}</ul>
      <h4>Steps</h4><ol class="discover-steps">${steps}</ol>
      ${link}
    </div>
  </details>`;
}

function renderDiscover(query) {
  const body = document.getElementById("discoverBody");
  const countEl = document.getElementById("discoverCount");
  if (!state.discover) {
    body.innerHTML = `<div class="placeholder">Loading recipes…</div>`;
    return;
  }
  const q = (query || "").trim().toLowerCase();
  const matches = !q
    ? state.discover
    : state.discover.filter((r) => {
        const hay = (r.title + " " + r.area + " " + r.category + " " +
          r.ingredients.map((i) => i.item).join(" ")).toLowerCase();
        return hay.includes(q);
      });
  const shown = matches.slice(0, DISCOVER_LIMIT);
  countEl.textContent = matches.length > shown.length
    ? `showing ${shown.length} of ${matches.length} — keep typing to narrow`
    : `${matches.length} recipe${matches.length === 1 ? "" : "s"}`;
  body.innerHTML = shown.length
    ? shown.map(discoverCard).join("")
    : `<div class="placeholder">No matches.</div>`;
}

async function openDiscover() {
  openSheet("discoverSheet");
  if (!state.discover) {
    renderDiscover("");
    try {
      state.discover = await fetch("/api/discover").then((r) => r.json());
    } catch {
      state.discover = [];
    }
  }
  renderDiscover(document.getElementById("discoverSearch").value);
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
  // swapMeal mutates the week (and re-syncs leftover lunches off a dinner)
  const repl = swapMeal(state.week, dayIndex, slot, state.library, state);
  if (!repl) {
    toast("No other recipe fits that slot");
    return;
  }
  renderWeek();
  await persist();
}

async function handleDislike(dayIndex, slot) {
  const id = state.week[dayIndex].meals[slot];
  if (id && !state.dislikes.includes(id)) state.dislikes.push(id);
  swapMeal(state.week, dayIndex, slot, state.library, state);
  renderWeek();
  await persist();
  toast("Won't suggest that again");
}

async function addSnack(snackId, dayIndex) {
  const day = state.week && state.week[dayIndex];
  if (!day) return;
  if (!Array.isArray(day.snacks)) day.snacks = [];
  day.snacks.push(snackId);
  renderWeek();
  await persist();
  const s = SNACK_BY_ID.get(snackId);
  toast(`Added ${s ? s.title : "snack"} to ${day.name}`);
}

async function removeSnack(dayIndex, si) {
  const day = state.week && state.week[dayIndex];
  if (!day || !Array.isArray(day.snacks)) return;
  day.snacks.splice(si, 1);
  renderWeek();
  await persist();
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
  document.getElementById("snackBody").addEventListener("click", (e) => {
    const btn = e.target.closest('[data-act="addsnack"]');
    if (!btn) return;
    addSnack(btn.dataset.snack, Number(btn.dataset.day));
  });

  document.getElementById("discoverBtn").addEventListener("click", openDiscover);
  document.getElementById("closeDiscoverBtn").addEventListener("click", () => closeSheet("discoverSheet"));
  document.getElementById("discoverSearch").addEventListener("input", (e) => renderDiscover(e.target.value));

  document.getElementById("closeRecipeBtn").addEventListener("click", () => closeSheet("recipeSheet"));

  // close a sheet by tapping the dimmed backdrop
  document.querySelectorAll(".sheet-backdrop").forEach((bd) => {
    bd.addEventListener("click", (e) => {
      if (e.target === bd) bd.hidden = true;
    });
  });

  document.getElementById("copyKrogerBtn").addEventListener("click", async () => {
    const text = krogerExport(state.week, state.byId, SNACK_BY_ID);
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
    if (btn.dataset.act === "recipe") {
      openRecipe(btn.dataset.id);
      return;
    }
    if (btn.dataset.act === "removesnack") {
      removeSnack(Number(btn.dataset.day), Number(btn.dataset.si));
      return;
    }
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
