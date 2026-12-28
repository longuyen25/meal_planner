// Curated healthy snacks & mini-meals — high-protein, lower-calorie, simple,
// and respecting the household rules (no mushrooms, no diet sodas). Macros are
// approximate and PER SINGLE SERVING (one person, one portion). Each snack has
// structured ingredients so it can be added to a day and feed the shopping list.

export const SNACK_INTRO =
  "Small, high-protein bites for when you're craving breakfast or need to head off a junk-food snack. Macros are per single serving. Tap a day to add one to your plan — it'll count toward that day's totals and the shopping list.";

export const SNACKS = [
  {
    id: "snack-chia-pudding",
    title: "Chia Seed Pudding",
    tag: "Breakfast craving",
    desc: "3 tbsp chia + 3/4 cup unsweetened almond milk + 1/2 cup nonfat Greek yogurt; stir, chill overnight, top with berries and a drizzle of honey.",
    macros: { calories: 260, protein: 20, carbs: 26, fat: 10 },
    ingredients: [
      { quantity: 3, unit: "tbsp", item: "chia seeds" },
      { quantity: 0.75, unit: "cup", item: "unsweetened almond milk" },
      { quantity: 0.5, unit: "cup", item: "nonfat Greek yogurt" },
      { quantity: 0.5, unit: "cup", item: "mixed berries" },
      { quantity: 1, unit: "tsp", item: "honey" },
    ],
  },
  {
    id: "snack-overnight-oats",
    title: "Protein Overnight Oats",
    tag: "Breakfast craving",
    desc: "1/3 cup rolled oats, 1 scoop vanilla protein, 1 tbsp chia, 3/4 cup almond milk. Stir and refrigerate overnight; add cinnamon and a few berries.",
    macros: { calories: 320, protein: 28, carbs: 34, fat: 8 },
    ingredients: [
      { quantity: 0.33, unit: "cup", item: "rolled oats" },
      { quantity: 1, unit: "scoop", item: "vanilla protein powder" },
      { quantity: 1, unit: "tbsp", item: "chia seeds" },
      { quantity: 0.75, unit: "cup", item: "unsweetened almond milk" },
      { quantity: 0.25, unit: "cup", item: "mixed berries" },
    ],
  },
  {
    id: "snack-cottage-breakfast-bowl",
    title: "Cottage Cheese Breakfast Bowl",
    tag: "Breakfast craving",
    desc: "1 cup low-fat cottage cheese with blueberries, a pinch of cinnamon, and a small handful of chopped walnuts.",
    macros: { calories: 270, protein: 26, carbs: 18, fat: 10 },
    ingredients: [
      { quantity: 1, unit: "cup", item: "low-fat cottage cheese" },
      { quantity: 0.5, unit: "cup", item: "blueberries" },
      { quantity: 1, unit: "tbsp", item: "chopped walnuts" },
    ],
  },
  {
    id: "snack-greek-yogurt-bowl",
    title: "Greek Yogurt Protein Bowl",
    tag: "High protein",
    desc: "1 cup nonfat Greek yogurt, mixed berries, 1 tsp honey, and 1 tbsp slivered almonds.",
    macros: { calories: 240, protein: 23, carbs: 24, fat: 6 },
    ingredients: [
      { quantity: 1, unit: "cup", item: "nonfat Greek yogurt" },
      { quantity: 0.5, unit: "cup", item: "mixed berries" },
      { quantity: 1, unit: "tsp", item: "honey" },
      { quantity: 1, unit: "tbsp", item: "slivered almonds" },
    ],
  },
  {
    id: "snack-cottage-pineapple",
    title: "Cottage Cheese & Pineapple",
    tag: "Quick",
    desc: "1 cup low-fat cottage cheese with a half cup of diced pineapple. Sweet, fast, and very high protein.",
    macros: { calories: 200, protein: 24, carbs: 18, fat: 4 },
    ingredients: [
      { quantity: 1, unit: "cup", item: "low-fat cottage cheese" },
      { quantity: 0.5, unit: "cup", item: "diced pineapple" },
    ],
  },
  {
    id: "snack-whey-shake",
    title: "Whey Protein Shake",
    tag: "Quick",
    desc: "1 scoop whey, 1 cup unsweetened almond milk, half a frozen banana, ice. Blend.",
    macros: { calories: 220, protein: 30, carbs: 18, fat: 4 },
    ingredients: [
      { quantity: 1, unit: "scoop", item: "whey protein powder" },
      { quantity: 1, unit: "cup", item: "unsweetened almond milk" },
      { quantity: 0.5, unit: "whole", item: "banana" },
    ],
  },
  {
    id: "snack-green-smoothie",
    title: "Green Protein Smoothie",
    tag: "Breakfast craving",
    desc: "1 scoop protein, big handful spinach, 1 cup almond milk, 1/2 banana, 1 tbsp peanut butter. Blend until smooth.",
    macros: { calories: 300, protein: 30, carbs: 24, fat: 11 },
    ingredients: [
      { quantity: 1, unit: "scoop", item: "protein powder" },
      { quantity: 1, unit: "cup", item: "unsweetened almond milk" },
      { quantity: 0.5, unit: "whole", item: "banana" },
      { quantity: 1, unit: "tbsp", item: "peanut butter" },
      { quantity: 1, unit: "cup", item: "spinach" },
    ],
  },
  {
    id: "snack-turkey-rollups",
    title: "Turkey & Avocado Roll-Ups",
    tag: "High protein",
    desc: "4 slices deli turkey wrapped around avocado slices; a squeeze of lime and cracked pepper. No bread needed.",
    macros: { calories: 220, protein: 22, carbs: 6, fat: 13 },
    ingredients: [
      { quantity: 4, unit: "oz", item: "deli turkey breast" },
      { quantity: 0.5, unit: "whole", item: "avocado" },
    ],
  },
  {
    id: "snack-edamame",
    title: "Steamed Edamame",
    tag: "Quick",
    desc: "1 cup edamame in the pod, steamed and tossed with flaky salt. Plant protein and fiber to kill a craving.",
    macros: { calories: 190, protein: 18, carbs: 15, fat: 8 },
    ingredients: [{ quantity: 1, unit: "cup", item: "edamame, in pod" }],
  },
  {
    id: "snack-eggs-fruit",
    title: "Hard-Boiled Eggs + Fruit",
    tag: "Breakfast craving",
    desc: "2 hard-boiled eggs with an apple or orange. Classic, portable, no cooking once they're boiled.",
    macros: { calories: 230, protein: 14, carbs: 22, fat: 10 },
    ingredients: [
      { quantity: 2, unit: "whole", item: "eggs" },
      { quantity: 1, unit: "whole", item: "apple" },
    ],
  },
  {
    id: "snack-mini-scramble",
    title: "Mini Scramble with Spinach",
    tag: "Breakfast craving",
    desc: "2 eggs scrambled with a handful of spinach and a sprinkle of cheese. 5 minutes on the stovetop.",
    macros: { calories: 220, protein: 18, carbs: 3, fat: 15 },
    ingredients: [
      { quantity: 2, unit: "whole", item: "eggs" },
      { quantity: 1, unit: "cup", item: "spinach" },
      { quantity: 0.25, unit: "cup", item: "shredded cheese" },
    ],
  },
  {
    id: "snack-jerky-cheese",
    title: "Jerky + String Cheese",
    tag: "Quick",
    desc: "1 oz beef or turkey jerky with a part-skim mozzarella stick. Grab-and-go, all protein.",
    macros: { calories: 200, protein: 24, carbs: 6, fat: 9 },
    ingredients: [
      { quantity: 1, unit: "oz", item: "beef jerky" },
      { quantity: 1, unit: "whole", item: "string cheese" },
    ],
  },
];

export const SNACK_BY_ID = new Map(SNACKS.map((s) => [s.id, s]));
