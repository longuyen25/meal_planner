#!/usr/bin/env python3
"""
USDA macro verification (build-time, not runtime).

For every recipe in data/recipes.json this:
  1. parses each ingredient (quantity, unit, item) into grams,
  2. looks the food up in USDA FoodData Central (cached on disk),
  3. sums per-100g macros -> per-serving calories/protein/carbs/fat,
  4. compares the computed macros against the authored ones,
  5. writes a report and (with --apply) updates the library, keeping the
     authored value as `macrosAuthored` and adding `macroSource:"usda"`.

This keeps the shipped app fully static — it runs once here, offline thereafter.

Setup:
  1. Get a free key at https://fdc.nal.usda.gov/api-key-signup.html
  2. export USDA_API_KEY=your_key      (or put it in data/.usda_key)

Usage:
  python usda_macros.py --dry-run        # parse + show grams/food names, NO network
  python usda_macros.py                  # compute via USDA, write report (no library change)
  python usda_macros.py --apply          # also update data/recipes.json macros
"""

import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.abspath(__file__))
RECIPES = os.path.join(ROOT, "data", "recipes.json")
CACHE = os.path.join(ROOT, "data", "usda_cache.json")
REPORT = os.path.join(ROOT, "data", "usda_report.txt")
KEYFILE = os.path.join(ROOT, "data", ".usda_key")

API = "https://api.nal.usda.gov/fdc/v1/foods/search"

# ---- unit -> grams ---------------------------------------------------------

WEIGHT_G = {"oz": 28.35, "ounce": 28.35, "ounces": 28.35, "lb": 453.59,
            "lbs": 453.59, "pound": 453.59, "pounds": 453.59,
            "g": 1.0, "gram": 1.0, "grams": 1.0}

VOL_ML = {"tsp": 4.93, "teaspoon": 4.93, "tbsp": 14.79, "tablespoon": 14.79,
          "cup": 236.6, "cups": 236.6}

# g/ml density for volume-measured items (keyword match on the item name)
DENSITY = {
    "oil": 0.92, "butter": 0.96, "ghee": 0.92, "honey": 1.42, "syrup": 1.37,
    "soy sauce": 1.15, "tamari": 1.15, "hoisin": 1.30, "oyster sauce": 1.25,
    "fish sauce": 1.20, "vinegar": 1.01, "wine": 0.99, "broth": 1.0,
    "stock": 1.0, "water": 1.0, "cream": 1.01, "milk": 1.03, "yogurt": 1.03,
    "salsa": 1.03, "sauce": 1.10, "pesto": 0.95, "tzatziki": 1.03,
    "sugar": 0.85, "flour": 0.53, "panko": 0.21, "breadcrumb": 0.45,
    "cornstarch": 0.54, "tahini": 1.05, "mustard": 1.0, "pepper": 0.46,
}

# grams per cup for specific bulky items (overrides DENSITY when matched)
CUP_G = {
    "rice": 185, "quinoa": 170, "farro": 200, "orzo": 200, "couscous": 173,
    "bulgur": 140, "oats": 90, "polenta": 160, "penne": 100, "linguine": 110,
    "noodle": 100, "pasta": 100, "bean": 180, "chickpea": 160, "lentil": 192,
    "corn": 145, "edamame": 155, "peas": 145, "broccoli": 91, "cabbage": 70,
    "spinach": 30, "arugula": 20, "kale": 67, "snap pea": 63, "green bean": 110,
    "bell pepper": 149, "cherry": 149, "cauliflower": 107, "brussels": 88,
    "zucchini": 124, "asparagus": 134, "okra": 100, "cheese": 113,
    "mozzarella": 112, "parmesan": 90, "feta": 150, "cilantro": 16,
    "parsley": 60, "basil": 24, "scallion": 100, "kimchi": 150, "slaw": 90,
    "bean sprout": 104, "napa": 70, "bok choy": 70, "tomato": 180, "onion": 160,
}

# grams per piece for count-measured items ("whole", "clove", "can", etc.)
PIECE_G = {
    "garlic": 3, "clove": 3, "egg": 50, "avocado": 150, "lemon": 58,
    "lime": 67, "orange": 130, "onion": 110, "shallot": 30, "scallion": 15,
    "green onion": 15, "bell pepper": 119, "jalapeno": 14, "jalapeño": 14,
    "poblano": 17, "habanero": 8, "scotch bonnet": 8, "chili": 14,
    "zucchini": 196, "eggplant": 250, "fennel": 234, "cucumber": 200,
    "sweet potato": 130, "potato": 173, "plantain": 179, "tomato": 123,
    "corn": 90, "ear": 90, "tortilla": 30, "pita": 60, "naan": 90,
    "bun": 50, "roll": 70, "hoagie": 85, "bratwurst": 85, "brat": 85,
    "sausage": 75, "link": 75, "drumstick": 75, "thigh": 110, "breast": 170,
    "lemongrass": 12, "celery": 40, "fillet": 170, "rack": 700,
    "can": 425, "bouillon": 4,
}
CAN_DRAINED_G = 260  # beans/chickpeas drained

# nutrient ids in FDC: 1008 kcal, 1003 protein, 1004 fat, 1005 carbs
NUTR = {"1008": "calories", "1003": "protein", "1004": "fat", "1005": "carbs",
        "208": "calories", "203": "protein", "204": "fat", "205": "carbs"}

STOPWORDS = re.compile(
    r"\b(boneless|skinless|skin-on|bone-in|thinly|sliced|diced|chopped|minced|"
    r"drained|rinsed|trimmed|peeled|deveined|cooked|dry|uncooked|fresh|frozen|"
    r"shredded|grated|crumbled|halved|seeded|cubed|ground|lean|large|small|"
    r"medium|to taste|finely|coarse|coarsely|tender|part|day-old|thawed|"
    r"into|pieces|rounds|strips|wedges|rings|half-moons|lengthwise)\b", re.I)


def clean_item(item):
    s = item.lower()
    s = re.sub(r"\(.*?\)", " ", s)          # drop parentheticals
    s = s.split(",")[0]                       # keep head noun phrase
    s = re.sub(r"\d+%?", " ", s)             # drop numbers/percents
    s = STOPWORDS.sub(" ", s)
    s = re.sub(r"[^a-z\s-]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def keyword_lookup(table, item, default=None):
    for k, v in table.items():
        if k in item:
            return v
    return default


def to_grams(ing):
    """Best-effort grams for one ingredient. Returns (grams, note)."""
    qty = float(ing.get("quantity") or 0)
    unit = (ing.get("unit") or "").lower().strip()
    item = ing.get("item", "").lower()
    if qty == 0:
        return 0.0, "to-taste (skipped)"
    if unit in WEIGHT_G:
        return qty * WEIGHT_G[unit], f"{unit}"
    if unit in VOL_ML:
        ml = qty * VOL_ML[unit]
        cup_g = keyword_lookup(CUP_G, item)
        if unit in ("cup", "cups") and cup_g:
            return qty * cup_g, "cup-table"
        dens = keyword_lookup(DENSITY, item, 1.0)
        return ml * dens, f"{unit}*{dens}g/ml"
    if unit == "rack":
        return qty * 900, "rack(~900g)"
    if unit in ("can", "cans"):
        if keyword_lookup({"bean": 1, "chickpea": 1, "lentil": 1, "pea": 1}, item):
            return qty * CAN_DRAINED_G, "can-drained"
        return qty * keyword_lookup(PIECE_G, item, 400), "can"
    # count units: whole, clove, rack, "", etc.
    g = keyword_lookup(PIECE_G, item)
    if g:
        return qty * g, "piece"
    return qty * 80, "piece-default(80g)"  # rough fallback


# ---- USDA FDC client (cached) ----------------------------------------------

def load_cache():
    try:
        return json.load(open(CACHE))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_cache(c):
    json.dump(c, open(CACHE, "w"), indent=0)


def fdc_per100g(query, api_key, cache):
    """Return dict of per-100g macros for the best food match, cached."""
    key = query.strip().lower()
    if key in cache:
        return cache[key]
    params = urllib.parse.urlencode({
        "query": query, "pageSize": 1, "api_key": api_key,
        "dataType": "Foundation,SR Legacy",
    })
    url = f"{API}?{params}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=20) as r:
                data = json.load(r)
            break
        except Exception as e:
            if attempt == 2:
                cache[key] = None
                return None
            time.sleep(1.5)
    foods = data.get("foods") or []
    if not foods:
        cache[key] = None
        return None
    out = {"calories": 0, "protein": 0, "carbs": 0, "fat": 0,
           "desc": foods[0].get("description", "")}
    for n in foods[0].get("foodNutrients", []):
        nid = str(n.get("nutrientId") or n.get("nutrientNumber") or "")
        if nid in NUTR:
            out[NUTR[nid]] = n.get("value", 0) or 0
    # energy sometimes only in kJ; derive from macros if kcal missing
    if not out["calories"]:
        out["calories"] = out["protein"] * 4 + out["carbs"] * 4 + out["fat"] * 9
    cache[key] = out
    return out


# ---- main ------------------------------------------------------------------

def get_api_key():
    k = os.environ.get("USDA_API_KEY")
    if k:
        return k.strip()
    if os.path.exists(KEYFILE):
        return open(KEYFILE).read().strip()
    return None


def main():
    dry = "--dry-run" in sys.argv
    apply = "--apply" in sys.argv
    recipes = json.load(open(RECIPES))

    api_key = None
    if not dry:
        api_key = get_api_key()
        if not api_key:
            print("No USDA API key found.\n"
                  "  Get one free at https://fdc.nal.usda.gov/api-key-signup.html\n"
                  "  Then: export USDA_API_KEY=your_key   (or save it to data/.usda_key)\n"
                  "  Tip: run `python usda_macros.py --dry-run` to preview parsing with no key.")
            sys.exit(1)

    cache = {} if dry else load_cache()
    report_lines = []
    cal_diffs, prot_diffs, unmatched = [], [], 0

    for ri, r in enumerate(recipes):
        comp = {"calories": 0.0, "protein": 0.0, "carbs": 0.0, "fat": 0.0}
        miss = []
        for ing in r["ingredients"]:
            grams, note = to_grams(ing)
            if grams <= 0:
                continue
            name = clean_item(ing["item"])
            if dry:
                if ri < 3:
                    report_lines.append(f"    {grams:6.0f}g  [{note:16}] {name}  <- {ing['item']}")
                continue
            per100 = fdc_per100g(name, api_key, cache)
            if not per100:
                miss.append(name)
                continue
            f = grams / 100.0
            for m in ("calories", "protein", "carbs", "fat"):
                comp[m] += per100[m] * f
        if dry:
            if ri < 3:
                report_lines.insert(len(report_lines) - len(r["ingredients"]),
                                    f"\n{r['title']} ({r['cuisine']}):")
            continue

        # per serving
        sv = r.get("servings", 2) or 2
        usda = {k: round(v / sv) for k, v in comp.items()}
        auth = r["macrosPerServing"]
        dcal = usda["calories"] - auth["calories"]
        dprot = usda["protein"] - auth["protein"]
        cal_diffs.append(abs(dcal))
        prot_diffs.append(abs(dprot))
        if miss:
            unmatched += 1
        flag = " <-- large" if abs(dcal) > 150 or abs(dprot) > 18 else ""
        report_lines.append(
            f"{r['id']:40} auth {auth['calories']:4}/{auth['protein']:2}g  "
            f"usda {usda['calories']:4}/{usda['protein']:2}g  "
            f"d {dcal:+4}/{dprot:+3}g{flag}"
            + (f"  miss:{miss}" if miss else ""))
        r["_usda"] = usda  # stash for optional apply

    if dry:
        print("DRY RUN — parsed grams & cleaned food names (first 3 recipes):\n")
        print("\n".join(report_lines))
        print("\nLooks reasonable? Then add your API key and run without --dry-run.")
        return

    save_cache(cache)
    n = len(recipes)
    mean_cal = sum(cal_diffs) / n
    mean_prot = sum(prot_diffs) / n
    big = sum(1 for d in cal_diffs if d > 150)
    header = (
        f"USDA verification over {n} recipes\n"
        f"  mean |calorie diff| authored vs USDA: {mean_cal:.0f} cal\n"
        f"  mean |protein diff|:                  {mean_prot:.1f} g\n"
        f"  recipes with >150 cal diff:           {big}\n"
        f"  recipes with an unmatched ingredient: {unmatched}\n"
        + "-" * 70)
    open(REPORT, "w").write(header + "\n" + "\n".join(report_lines) + "\n")
    print(header)
    print(f"\nFull report -> {REPORT}")

    if apply:
        for r in recipes:
            if "_usda" in r:
                r["macrosAuthored"] = r["macrosPerServing"]
                r["macrosPerServing"] = r.pop("_usda")
                r["macroSource"] = "usda"
        json.dump(recipes, open(RECIPES, "w"), indent=2)
        print(f"\nApplied USDA macros to {RECIPES} (authored values kept as macrosAuthored).")
    else:
        print("\nReview the report, then re-run with --apply to update the library.")


if __name__ == "__main__":
    main()
