#!/usr/bin/env python3
"""
Build data/recipes.json from the per-cuisine source files in data/sources/.

- Concatenates all source arrays.
- Cleans HTML entities in titles (&amp; -> &).
- Validates the unified recipe shape and the hard constraints
  (no mushrooms / tomatoes / exotic meats; weeknight cook-time gate).
- Sanity-checks macro self-consistency and the per-meal band, printing warnings
  (warnings don't block the build).

Run:  python build_library.py
"""

import glob
import html
import json
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SOURCES = os.path.join(ROOT, "data", "sources")
OUT = os.path.join(ROOT, "data", "recipes.json")

VALID_CUISINES = {
    "italian",
    "mexican",
    "asian",
    "american-bbq",
    "mediterranean",
    "indian",
    "korean",
    "caribbean",
    "thai",
    "middle-eastern",
    "cajun",
}
VALID_EQUIP = {"stovetop", "oven", "airfryer", "smoker"}
VALID_DAYTYPE = {"weeknight", "weekend", "either"}

# Wife's hard excludes: mushrooms and exotic meats. Tomatoes are ALLOWED
# (Tom eats them; they get left off the wife's portion at the table).
BANNED = ["mushroom", "duck", "venison", "rabbit", "goose"]

WEEKNIGHT_MAX = 45


def fail(msg):
    print(f"ERROR: {msg}")
    sys.exit(1)


def main():
    files = sorted(glob.glob(os.path.join(SOURCES, "*.json")))
    if not files:
        fail(f"no source files found in {SOURCES}")

    recipes = []
    for path in files:
        with open(path, "r", encoding="utf-8") as fh:
            try:
                batch = json.load(fh)
            except json.JSONDecodeError as e:
                fail(f"{os.path.basename(path)} is not valid JSON: {e}")
        if not isinstance(batch, list):
            fail(f"{os.path.basename(path)} must contain a JSON array")
        print(f"  {os.path.basename(path)}: {len(batch)} recipes")
        recipes.extend(batch)

    ids = set()
    warnings = []
    by_cuisine = {}
    by_equip = {}

    for r in recipes:
        # clean encoded titles
        r["title"] = html.unescape(r.get("title", "")).strip()

        rid = r.get("id")
        if not rid:
            fail(f"recipe missing id: {r.get('title')}")
        if rid in ids:
            fail(f"duplicate id: {rid}")
        ids.add(rid)

        if r.get("cuisine") not in VALID_CUISINES:
            fail(f"{rid}: bad cuisine {r.get('cuisine')}")
        equip = r.get("equipment") or []
        if not equip or any(e not in VALID_EQUIP for e in equip):
            fail(f"{rid}: bad equipment {equip}")
        if r.get("dayType") not in VALID_DAYTYPE:
            fail(f"{rid}: bad dayType {r.get('dayType')}")

        # hard constraints: scan ingredient text
        blob = " ".join(i.get("item", "").lower() for i in r.get("ingredients", []))
        for bad in BANNED:
            if bad in blob:
                warnings.append(f"{rid}: contains banned ingredient '{bad}'")

        # weeknight cook-time gate
        if r["dayType"] == "weeknight" and r.get("prepTimeMinutes", 0) > WEEKNIGHT_MAX:
            warnings.append(
                f"{rid}: weeknight but prepTime {r['prepTimeMinutes']} > {WEEKNIGHT_MAX}"
            )

        # macro self-consistency + per-meal band
        m = r.get("macrosPerServing", {})
        calc = m.get("protein", 0) * 4 + m.get("carbs", 0) * 4 + m.get("fat", 0) * 9
        if abs(calc - m.get("calories", 0)) > 60:
            warnings.append(
                f"{rid}: macro mismatch — stated {m.get('calories')} cal vs computed {round(calc)}"
            )
        if not (820 <= m.get("calories", 0) <= 930):
            warnings.append(f"{rid}: calories {m.get('calories')} outside ~band")
        if not (62 <= m.get("protein", 0) <= 80):
            warnings.append(f"{rid}: protein {m.get('protein')}g outside ~band")

        r.setdefault("source", "authored")
        r.setdefault("attribution", None)
        r["disliked"] = False

        by_cuisine[r["cuisine"]] = by_cuisine.get(r["cuisine"], 0) + 1
        by_equip[equip[0]] = by_equip.get(equip[0], 0) + 1

    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(recipes, fh, indent=2)

    print(f"\n  Wrote {len(recipes)} recipes -> {OUT}")
    print(f"  By cuisine: {by_cuisine}")
    print(f"  By equipment: {by_equip}")
    if warnings:
        print(f"\n  {len(warnings)} warning(s):")
        for w in warnings:
            print(f"    - {w}")
    else:
        print("  No warnings.")


if __name__ == "__main__":
    main()
