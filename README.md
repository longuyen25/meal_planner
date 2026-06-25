# Meal Planner

A weekly meal planner for Tom & his wife — generates a week of lunches &
dinners from an owned recipe library, shows macros against a daily target, lets
you swap or dislike any meal (dislikes are learned and persisted), and builds a
consolidated, aisle-grouped shopping list with a Kroger-ready export. Plus a
panel of healthy snacks / breakfast-craving mini-meals.

No build step, no Node, no API keys — it runs on Python's standard library.

## Run it

```bash
cd meal_planner
python app.py
```

It starts a local server and opens **http://localhost:8765** in your browser.
Press **Ctrl+C** in the terminal to stop it.

## What it does

- **Auto-generates a week** of 7 days × (lunch + dinner) = 14 meals.
- **Macros per meal** plus a daily total checked against the target
  (1,700–1,800 cal / 130–150 g protein). Each meal is anchored to ~850–900 cal
  and 65–75 g protein.
- **Planning rules:** weeknights pull quick meals (≤45 min) — including quick
  smokes like brats/burgers/individual chicken; long smokes (brisket, pulled
  pork, ribs) are weekend-only. Methods and cuisines are spread across the week.
- **Wife's portion** note on every meal (~80%); tomato dishes flag "leave tomato
  off her plate."
- **One-tap Swap** and **Dislike** on each meal. Dislikes persist to disk and are
  never suggested again.
- **Shopping List** → consolidates ingredients, groups by aisle, and **Copy for
  Kroger** puts a clean list on your clipboard.
- **Snacks** → curated high-protein snacks & breakfast-craving mini-meals.

## Project layout

```
meal_planner/
  app.py                 # zero-dependency Python web server (serves UI + JSON API)
  build_library.py       # merges data/sources/*.json -> data/recipes.json (+ validation)
  data/
    sources/             # per-cuisine authored recipe files
    recipes.json         # the built library (generated)
    state.json           # { dislikes, savedWeek } — your persisted state
  static/
    index.html
    styles.css
    js/
      app.js             # UI controller + persistence
      planner.js         # week generation / swap / macro roll-ups (pure)
      shopping.js        # ingredient consolidation + Kroger export
      snacks.js          # curated snack list
```

## Rebuilding the recipe library

Edit or add files under `data/sources/` (one JSON array of recipes per file),
then:

```bash
python build_library.py
```

This validates the unified recipe shape, the household rules (no mushrooms /
exotic meats), the weeknight cook-time gate, and macro self-consistency, then
writes `data/recipes.json`.

## Cuisines in the library

Italian · Mexican/Tex-Mex · Asian · American/BBQ · Mediterranean · Indian ·
Korean · Caribbean/Jerk · Thai · Middle Eastern · Cajun/Creole

## Notes

- v1 uses an owned, authored library with macros tuned to the per-meal band (no
  runtime API calls). Future options: scale the library, pull TheMealDB for more
  variety, or verify macros against USDA FoodData Central.
- State lives in plain files on disk, so it survives restarts and is easy to back
  up or copy between machines.
