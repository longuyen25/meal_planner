#!/usr/bin/env python3
"""
Headless planner simulation — a faithful Python port of static/js/planner.js,
used to verify the planning rules across MANY generated weeks without a browser.

For each simulated week it checks the hard invariants:
  - 7 days x (lunch, dinner), no recipe repeated within a week
  - no long/weekend-only recipe scheduled on a weeknight
  - every slot filled
And it gathers stats on daily macro totals and method/cuisine/protein spread.

Run:  python simulate.py [num_weeks]
"""

import json
import os
import random
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
recipes = json.load(open(os.path.join(ROOT, "data", "recipes.json")))

DAYS = [("Mon", "weeknight"), ("Tue", "weeknight"), ("Wed", "weeknight"),
        ("Thu", "weeknight"), ("Fri", "weeknight"), ("Sat", "weekend"), ("Sun", "weekend")]
SLOTS = ["lunch", "dinner"]
WEEKNIGHT_MAX = 45

PROTEIN_KEYS = ["shrimp", "salmon", "cod", "catfish", "tilapia", "fish", "tuna",
                "chicken", "turkey", "beef", "steak", "sirloin", "brisket", "pork",
                "sausage", "bratwurst", "tofu", "paneer", "egg"]


def meal_protein(r):
    blob = " ".join((i.get("item", "") or "").lower() for i in r["ingredients"])
    for k in PROTEIN_KEYS:
        if k in blob:
            if k in ("steak", "sirloin", "brisket"):
                return "beef"
            if k in ("cod", "catfish", "tilapia", "fish", "tuna"):
                return "fish"
            if k == "bratwurst":
                return "sausage"
            return k
    return "other"


def equip(r):
    return (r.get("equipment") or ["stovetop"])[0]


def eligible(r, day_type):
    if day_type == "weekend":
        return True
    if r["dayType"] == "weekend":
        return False
    return r["prepTimeMinutes"] <= WEEKNIGHT_MAX


def score(r, slot, recent, used_cuisines):
    s = random.random() * 1.5
    eq = equip(r)
    if recent and equip(recent[0]) == eq:
        s -= 3
    if len(recent) > 1 and equip(recent[1]) == eq:
        s -= 1
    if recent and recent[0]["cuisine"] == r["cuisine"]:
        s -= 2
    if len(recent) > 1 and recent[1]["cuisine"] == r["cuisine"]:
        s -= 1
    if r["cuisine"] not in used_cuisines:
        s += 1.2
    p = meal_protein(r)
    if recent and meal_protein(recent[0]) == p:
        s -= 2
    if len(recent) > 1 and meal_protein(recent[1]) == p:
        s -= 1
    if slot == "lunch":
        if eq in ("airfryer", "stovetop"):
            s += 1
        s += max(0, (45 - r["prepTimeMinutes"]) / 45)
    m = r["macrosPerServing"]
    if 850 <= m["calories"] <= 900:
        s += 0.5
    if 65 <= m["protein"] <= 75:
        s += 0.5
    return s


FRESH_LUNCH_DAYS = [0, 2, 4]  # Mon, Wed, Fri cook a fresh lunch; others = leftovers


def _pick(slot, day_type, used, recent, used_cuisines):
    pool = [r for r in recipes if r["id"] not in used and eligible(r, day_type)]
    random.shuffle(pool)
    best, best_s = None, float("-inf")
    for r in pool:
        sc = score(r, slot, recent, used_cuisines)
        if sc > best_s:
            best_s, best = sc, r
    if best:
        used.add(best["id"])
        recent.insert(0, best)
        del recent[3:]
        used_cuisines.add(best["cuisine"])
    return best


def generate_week():
    used, recent, used_cuisines = set(), [], set()
    week = [{"name": n, "dayType": dt, "meals": {}, "lunchKind": None, "lunchFrom": None}
            for n, dt in DAYS]
    # 1) seven distinct dinners
    for day in week:
        d = _pick("dinner", day["dayType"], used, recent, used_cuisines)
        day["meals"]["dinner"] = d["id"] if d else None
    # 2) lunches: fresh on FRESH_LUNCH_DAYS, else leftovers of prior dinner
    for di, day in enumerate(week):
        if di not in FRESH_LUNCH_DAYS and di > 0 and week[di - 1]["meals"]["dinner"]:
            day["meals"]["lunch"] = week[di - 1]["meals"]["dinner"]
            day["lunchKind"], day["lunchFrom"] = "leftover", di - 1
        else:
            l = _pick("lunch", day["dayType"], used, recent, used_cuisines)
            day["meals"]["lunch"] = l["id"] if l else None
            day["lunchKind"] = "fresh"
    return week


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    by_id = {r["id"]: r for r in recipes}
    problems = 0
    cal_ok = prot_ok = 0
    day_count = 0
    quick_smoke_weeknights = 0
    total_cooks = 0

    for _ in range(n):
        week = generate_week()
        dinners, fresh = [], []
        for di, day in enumerate(week):
            is_wknd = day["dayType"] == "weekend"
            cal = prot = 0
            for slot in SLOTS:
                r = by_id.get(day["meals"][slot])
                if not r:
                    problems += 1
                    continue
                if not is_wknd and r["dayType"] == "weekend":
                    problems += 1  # long/weekend-only recipe on a weeknight
                if not is_wknd and equip(r) == "smoker":
                    quick_smoke_weeknights += 1
                cal += r["macrosPerServing"]["calories"]
                prot += r["macrosPerServing"]["protein"]
            # leftover lunches must mirror the previous day's dinner
            if day["lunchKind"] == "leftover":
                if day["meals"]["lunch"] != week[di - 1]["meals"]["dinner"]:
                    problems += 1
            else:
                fresh.append(day["meals"]["lunch"])
            dinners.append(day["meals"]["dinner"])
            day_count += 1
            if 1700 <= cal <= 1800:
                cal_ok += 1
            if 130 <= prot <= 150:
                prot_ok += 1
        cooks = [c for c in dinners + fresh if c]
        if len(cooks) != len(set(cooks)):
            problems += 1  # a distinct cook (dinner / fresh lunch) was repeated
        total_cooks += len(set(cooks))

    print(f"Simulated {n} weeks ({day_count} days) over {len(recipes)} recipes\n")
    print(f"  Hard-rule violations (cook-repeat / long-smoke-weeknight / bad-leftover / empty): {problems}")
    print(f"  Days within calorie target (1700-1800):  {cal_ok}/{day_count} ({100*cal_ok//day_count}%)")
    print(f"  Days within protein target (130-150g):    {prot_ok}/{day_count} ({100*prot_ok//day_count}%)")
    print(f"  Avg distinct dishes cooked per week:      {total_cooks/n:.1f}  (vs 14 if every meal were unique)")
    print(f"  Quick smokes placed on weeknights:        {quick_smoke_weeknights} (feature, not a bug)")
    print()
    print("PASS" if problems == 0 else f"FAIL — {problems} hard-rule violations")


if __name__ == "__main__":
    main()
