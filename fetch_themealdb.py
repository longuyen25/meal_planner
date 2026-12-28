#!/usr/bin/env python3
"""
Fetch a "Discover" pool from TheMealDB — a browsable library of real-world
recipes that complements (but stays separate from) the macro-tuned planner.

Why separate: TheMealDB recipes carry no nutrition data and aren't built to the
850-900 cal / 65-75g band, so mixing them into the auto-planner would break its
macro targeting. Instead they live in their own Discover list (with attribution)
for browsing and cooking inspiration.

This is a build-time fetch (run once); the app then serves data/discover.json
statically. Uses the free TheMealDB test key "1".

Run:  python fetch_themealdb.py
"""

import json
import os
import string
import time
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "data", "discover.json")
API = "https://www.themealdb.com/api/json/v1/1/search.php?f="

# Household hard excludes: mushrooms + truly exotic meats. (Lamb/goat kept —
# they're normal proteins and add variety; tomatoes are allowed.)
EXCLUDE = ["mushroom", "duck", "rabbit", "venison", "goose", "pheasant",
           "kangaroo", "ostrich", "frog", "snail", "quail", "boar"]

# Map TheMealDB "area" to our cuisine tags where it lines up (for a nicer badge);
# anything else keeps its area label as-is.
AREA_TO_CUISINE = {
    "Italian": "italian", "Mexican": "mexican", "Chinese": "asian",
    "Japanese": "asian", "Vietnamese": "asian", "Thai": "thai",
    "Indian": "indian", "American": "american-bbq", "Greek": "mediterranean",
    "Turkish": "middle-eastern", "Moroccan": "middle-eastern",
}


def fetch_letter(letter):
    url = API + letter
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=25) as r:
                return (json.load(r).get("meals")) or []
        except Exception:
            if attempt == 2:
                return []
            time.sleep(1.5)


def ingredients_of(meal):
    out = []
    for i in range(1, 21):
        item = (meal.get(f"strIngredient{i}") or "").strip()
        measure = (meal.get(f"strMeasure{i}") or "").strip()
        if item:
            out.append({"measure": measure, "item": item})
    return out


def excluded(meal):
    blob = " ".join((meal.get(f"strIngredient{i}") or "").lower() for i in range(1, 21))
    blob += " " + (meal.get("strCategory") or "").lower()
    return any(x in blob for x in EXCLUDE)


def steps_of(meal):
    raw = (meal.get("strInstructions") or "").replace("\r\n", "\n")
    steps = [s.strip() for s in raw.split("\n") if s.strip()]
    # some entries are one big paragraph; fall back to sentence-ish chunks
    if len(steps) <= 1 and raw:
        steps = [s.strip() + "." for s in raw.split(". ") if s.strip()]
    return steps


def main():
    seen = {}
    for letter in string.ascii_lowercase:
        meals = fetch_letter(letter)
        for m in meals:
            mid = m.get("idMeal")
            if not mid or mid in seen:
                continue
            seen[mid] = m
        print(f"  {letter}: {len(meals):3} meals  (total unique so far: {len(seen)})")

    kept, dropped = [], 0
    for m in seen.values():
        if excluded(m):
            dropped += 1
            continue
        area = m.get("strArea") or "International"
        kept.append({
            "id": f"mealdb-{m['idMeal']}",
            "title": m.get("strMeal", "").strip(),
            "source": "themealdb",
            "attribution": "Recipe & image courtesy of TheMealDB.com",
            "area": area,
            "cuisine": AREA_TO_CUISINE.get(area),  # may be None -> UI shows area
            "category": m.get("strCategory") or "",
            "thumb": m.get("strMealThumb") or "",
            "sourceUrl": (m.get("strSource") or m.get("strYoutube") or "").strip(),
            "ingredients": ingredients_of(m),
            "instructions": steps_of(m),
        })

    kept.sort(key=lambda r: r["title"].lower())
    json.dump(kept, open(OUT, "w"), indent=2)
    print(f"\nKept {len(kept)} recipes, dropped {dropped} (mushrooms/exotic meat).")
    from collections import Counter
    print("By area:", dict(Counter(r["area"] for r in kept).most_common(12)))
    print(f"Wrote -> {OUT}")


if __name__ == "__main__":
    main()
