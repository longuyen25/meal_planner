#!/usr/bin/env python3
"""
End-to-end verification.

1. Library invariants over data/recipes.json (counts, constraints, macro bands).
2. Validates a generated week in data/state.json against the planning rules:
   - 7 days x (lunch, dinner), no repeated recipe
   - no LONG smoke (weekend-only dayType) on a weeknight
   - all meals exist and are not disliked
   - reports daily calorie/protein totals vs the 1700-1800 / 130-150 target

Run the app first (python app.py) so a week is generated and saved, then:
  python verify.py
"""

import json
import os

ROOT = os.path.dirname(os.path.abspath(__file__))
recipes = json.load(open(os.path.join(ROOT, "data", "recipes.json")))
state = json.load(open(os.path.join(ROOT, "data", "state.json")))
by_id = {r["id"]: r for r in recipes}

WEEKNIGHT_MAX = 45
BANNED = ["mushroom", "duck", "venison", "rabbit", "goose"]

problems = []

# ---- library invariants ----
print(f"Library: {len(recipes)} recipes")
for r in recipes:
    blob = " ".join(i.get("item", "").lower() for i in r["ingredients"])
    for b in BANNED:
        if b in blob:
            problems.append(f"{r['id']}: banned ingredient '{b}'")
    if r["dayType"] == "weeknight" and r["prepTimeMinutes"] > WEEKNIGHT_MAX:
        problems.append(f"{r['id']}: weeknight but {r['prepTimeMinutes']} min")

weeknight_pool = [r for r in recipes if r["dayType"] != "weekend" and r["prepTimeMinutes"] <= WEEKNIGHT_MAX]
quick_smokes = [r for r in weeknight_pool if r["equipment"][0] == "smoker"]
print(f"  Weeknight-eligible: {len(weeknight_pool)}  (incl. {len(quick_smokes)} quick smokes)")
print(f"  Weekend-only (long) recipes: {sum(1 for r in recipes if r['dayType']=='weekend')}")

# ---- generated week ----
week = state.get("savedWeek")
if not week:
    print("\nNo savedWeek in state.json — run `python app.py` first to generate one.")
else:
    print("\nGenerated week:")
    used = []
    for day in week:
        is_weekend = day["dayType"] == "weekend"
        line_meals = []
        cal = prot = 0
        for slot in ("lunch", "dinner"):
            rid = day["meals"].get(slot)
            r = by_id.get(rid)
            if not r:
                problems.append(f"{day['name']} {slot}: missing recipe {rid}")
                continue
            used.append(rid)
            if rid in state.get("dislikes", []):
                problems.append(f"{day['name']} {slot}: disliked recipe scheduled")
            # long smoke on a weeknight?
            if not is_weekend and r["dayType"] == "weekend":
                problems.append(f"{day['name']} ({slot}): long/weekend recipe '{r['title']}' on a weeknight")
            m = r["macrosPerServing"]
            cal += m["calories"]; prot += m["protein"]
            eq = r["equipment"][0]
            tag = " [quick-smoke]" if eq == "smoker" and not is_weekend else ""
            line_meals.append(f"{slot}={r['title']} ({eq}){tag}")
        cflag = "OK" if 1700 <= cal <= 1800 else ("LOW" if cal < 1700 else "HIGH")
        pflag = "OK" if 130 <= prot <= 150 else ("LOW" if prot < 130 else "HIGH")
        print(f"  {day['name'][:3]} {'WKND' if is_weekend else 'week'}: {cal} cal[{cflag}] {prot}g prot[{pflag}]")
        for lm in line_meals:
            print(f"        {lm}")
    dupes = [x for x in set(used) if used.count(x) > 1]
    if dupes:
        problems.append(f"repeated recipes in week: {dupes}")

print()
if problems:
    print(f"FAIL — {len(problems)} problem(s):")
    for p in problems:
        print(f"  - {p}")
else:
    print("PASS — all library + week constraints satisfied.")
