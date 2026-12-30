import type { GalleryFilters, MealLog, Recipe, StatsPeriod } from "../types";
import { getLocalDateString, isDateInPeriod } from "./dates";
import { normalizeText } from "./text";

export interface RecipeHistorySummary {
  count: number;
  lastLocalDate: string | null;
  lastEatenAt: string | null;
}

export type HistoryMap = Map<string, RecipeHistorySummary>;

export function buildHistoryMap(logs: MealLog[]): HistoryMap {
  const map: HistoryMap = new Map();
  for (const log of logs) {
    const prev = map.get(log.recipeId);
    if (!prev) {
      map.set(log.recipeId, {
        count: 1,
        lastLocalDate: log.localDate,
        lastEatenAt: log.eatenAt,
      });
    } else {
      prev.count += 1;
      // Pick the latest event by localDate first, then eatenAt
      const isLater =
        log.localDate > (prev.lastLocalDate ?? "") ||
        (log.localDate === prev.lastLocalDate &&
          log.eatenAt > (prev.lastEatenAt ?? ""));
      if (isLater) {
        prev.lastLocalDate = log.localDate;
        prev.lastEatenAt = log.eatenAt;
      }
    }
  }
  return map;
}

export function matchesSearch(recipe: Recipe, query: string): boolean {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return true;

  const tokens = normalizedQuery.split(" ").filter(Boolean);
  if (tokens.length === 0) return true;

  const fields = [
    normalizeText(recipe.title),
    ...recipe.ingredients.map((item) => normalizeText(item.name)),
  ];

  return tokens.every((token) => fields.some((field) => field.includes(token)));
}

export function filterRecipes(
  recipes: Recipe[],
  filters: GalleryFilters,
  historyMap: HistoryMap,
): Recipe[] {
  return recipes.filter((recipe) => {
    if (recipe.archived) return false;
    if (filters.mode === "long_ago") {
      const summary = historyMap.get(recipe.id);
      if (!summary || summary.count === 0) return false;
    }
    if (filters.maxEffort !== null && recipe.effort > filters.maxEffort) {
      return false;
    }
    if (filters.category !== null) {
      const targetCat = normalizeText(filters.category);
      const hasCategory = recipe.categories.some(
        (cat) => normalizeText(cat) === targetCat,
      );
      if (!hasCategory) return false;
    }
    if (!matchesSearch(recipe, filters.query)) {
      return false;
    }
    return true;
  });
}

// Mulberry32 deterministic PRNG for daily shuffle
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic daily shuffle for unmarked recipes that also spreads out
 * categories so dishes of the same category (e.g. sandwiches) aren't clumped together.
 */
export function shuffleUnmarkedRecipes(recipes: Recipe[], seed: number): Recipe[] {
  if (recipes.length <= 1) return [...recipes];

  // Canonical sort by ID before shuffling so insertion order never skews results
  const pool = [...recipes].sort((a, b) => a.id.localeCompare(b.id));
  const rng = createRng(seed ^ hashString("unmarked-v1"));

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  // Greedy category spreading
  const result: Recipe[] = [];
  const remaining = [...pool];

  while (remaining.length > 0) {
    if (result.length === 0) {
      result.push(remaining.shift()!);
      continue;
    }

    const prevCats = new Set(result[result.length - 1].categories.map(normalizeText));
    let bestIdx = remaining.findIndex(
      (candidate) =>
        candidate.categories.length === 0 ||
        candidate.categories.every((c) => !prevCats.has(normalizeText(c))),
    );

    if (bestIdx === -1) {
      // Fallback: prefer at least one different primary category
      const prevPrimary = result[result.length - 1].categories[0]
        ? normalizeText(result[result.length - 1].categories[0])
        : "";
      bestIdx = remaining.findIndex((candidate) => {
        const candPrimary = candidate.categories[0]
          ? normalizeText(candidate.categories[0])
          : "";
        return candPrimary !== prevPrimary;
      });
    }

    if (bestIdx === -1) {
      bestIdx = 0;
    }

    result.push(remaining.splice(bestIdx, 1)[0]);
  }

  return result;
}

export function sortHistoryOldestFirst(
  recipes: Recipe[],
  historyMap: HistoryMap,
): Recipe[] {
  return [...recipes].sort((a, b) => {
    const ha = historyMap.get(a.id);
    const hb = historyMap.get(b.id);
    const dateA = ha?.lastLocalDate ?? "";
    const dateB = hb?.lastLocalDate ?? "";
    if (dateA !== dateB) return dateA.localeCompare(dateB);

    const timeA = ha?.lastEatenAt ?? "";
    const timeB = hb?.lastEatenAt ?? "";
    if (timeA !== timeB) return timeA.localeCompare(timeB);

    return a.id.localeCompare(b.id);
  });
}

/**
 * Orders gallery recipes:
 * - In "long_ago" mode: only recipes with history, oldest last-eaten first.
 * - In "all" mode: alternates unmarked (daily shuffled, category-spread) and
 *   recipes with history (oldest last-eaten first), starting with unmarked.
 */
export function orderGalleryRecipes(
  filteredRecipes: Recipe[],
  historyMap: HistoryMap,
  mode: GalleryFilters["mode"],
  dailySeed: number,
): Recipe[] {
  if (mode === "long_ago") {
    return sortHistoryOldestFirst(filteredRecipes, historyMap);
  }

  const unmarked: Recipe[] = [];
  const withHistory: Recipe[] = [];

  for (const recipe of filteredRecipes) {
    const summary = historyMap.get(recipe.id);
    if (summary && summary.count > 0) {
      withHistory.push(recipe);
    } else {
      unmarked.push(recipe);
    }
  }

  const shuffledUnmarked = shuffleUnmarkedRecipes(unmarked, dailySeed);
  const sortedHistory = sortHistoryOldestFirst(withHistory, historyMap);

  const interleaved: Recipe[] = [];
  const maxLen = Math.max(shuffledUnmarked.length, sortedHistory.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (i < shuffledUnmarked.length) {
      interleaved.push(shuffledUnmarked[i]);
    }
    if (i < sortedHistory.length) {
      interleaved.push(sortedHistory[i]);
    }
  }
  return interleaved;
}

export interface SuggestThreeResult {
  picked: Recipe[];
  nextShownIds: string[];
  exhausted: boolean;
  remainingCount: number;
}

/**
 * Picks up to 3 unseen recipes from the current filtered list,
 * preferring distinct categories among the picked items.
 */
export function pickNextThree(
  candidates: Recipe[],
  alreadyShownIds: string[],
): SuggestThreeResult {
  const shownSet = new Set(alreadyShownIds);
  const unseen = candidates.filter((r) => !shownSet.has(r.id));

  if (unseen.length === 0) {
    return {
      picked: [],
      nextShownIds: alreadyShownIds,
      exhausted: true,
      remainingCount: 0,
    };
  }

  const picked: Recipe[] = [];
  const usedCategories = new Set<string>();
  const pool = [...unseen];

  while (picked.length < 3 && pool.length > 0) {
    // Prefer a candidate whose categories do not overlap with already picked ones
    let chosenIdx = pool.findIndex(
      (candidate) =>
        candidate.categories.length === 0 ||
        candidate.categories.every((cat) => !usedCategories.has(normalizeText(cat))),
    );

    if (chosenIdx === -1) {
      // Fallback: prefer a candidate with at least one new category
      chosenIdx = pool.findIndex((candidate) =>
        candidate.categories.some((cat) => !usedCategories.has(normalizeText(cat))),
      );
    }

    if (chosenIdx === -1) {
      chosenIdx = 0;
    }

    const [chosen] = pool.splice(chosenIdx, 1);
    picked.push(chosen);
    for (const cat of chosen.categories) {
      usedCategories.add(normalizeText(cat));
    }
  }

  const nextShownIds = [...alreadyShownIds, ...picked.map((r) => r.id)];
  const remainingCount = unseen.length - picked.length;

  return {
    picked,
    nextShownIds,
    exhausted: false,
    remainingCount,
  };
}

export function findRecipesByExactIngredient(
  recipes: Recipe[],
  ingredientName: string,
  excludeRecipeId?: string,
): Recipe[] {
  const normalizedTarget = normalizeText(ingredientName);
  if (!normalizedTarget) return [];
  return recipes.filter(
    (recipe) =>
      !recipe.archived &&
      recipe.id !== excludeRecipeId &&
      recipe.ingredients.some((ing) => normalizeText(ing.name) === normalizedTarget),
  );
}

export function collectAllIngredientSuggestions(recipes: Recipe[]): string[] {
  const seen = new Map<string, string>();
  for (const recipe of recipes) {
    for (const ing of recipe.ingredients) {
      const key = normalizeText(ing.name);
      if (key && !seen.has(key)) {
        seen.set(key, ing.name.trim());
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "ru"));
}

export function collectAllCategories(recipes: Recipe[]): string[] {
  const base = ["Сэндвичи", "Горячее", "Салаты", "Супы", "Завтраки"];
  const seen = new Map<string, string>();
  for (const cat of base) {
    seen.set(normalizeText(cat), cat);
  }
  for (const recipe of recipes) {
    if (recipe.archived) continue;
    for (const cat of recipe.categories) {
      const key = normalizeText(cat);
      if (key && !seen.has(key)) {
        seen.set(key, cat.trim());
      }
    }
  }
  return [...seen.values()];
}

export interface DishStatRow {
  recipeId: string;
  title: string;
  archived: boolean;
  count: number;
  lastLocalDate: string;
}

export interface DayLogGroup {
  localDate: string;
  entries: Array<{
    log: MealLog;
    recipeTitle: string;
    recipeArchived: boolean;
  }>;
}

export interface PeriodStats {
  totalMarks: number;
  uniqueDishes: number;
  byDish: DishStatRow[];
  byDay: DayLogGroup[];
}

export function computePeriodStats(
  logs: MealLog[],
  recipes: Recipe[],
  period: StatsPeriod,
  todayLocalDate: string = getLocalDateString(),
): PeriodStats {
  const recipeById = new Map<string, Recipe>();
  for (const r of recipes) {
    recipeById.set(r.id, r);
  }

  const periodLogs = logs
    .filter((log) => isDateInPeriod(log.localDate, period, todayLocalDate))
    .sort((a, b) => {
      if (a.localDate !== b.localDate) {
        return b.localDate.localeCompare(a.localDate);
      }
      return b.eatenAt.localeCompare(a.eatenAt);
    });

  const dishCounts = new Map<
    string,
    { count: number; lastLocalDate: string }
  >();
  const dayGroupsMap = new Map<string, DayLogGroup>();

  for (const log of periodLogs) {
    const existing = dishCounts.get(log.recipeId);
    if (!existing) {
      dishCounts.set(log.recipeId, {
        count: 1,
        lastLocalDate: log.localDate,
      });
    } else {
      existing.count += 1;
      if (log.localDate > existing.lastLocalDate) {
        existing.lastLocalDate = log.localDate;
      }
    }

    const recipe = recipeById.get(log.recipeId);
    const entry = {
      log,
      recipeTitle: recipe?.title ?? "Удалённое блюдо",
      recipeArchived: recipe?.archived ?? false,
    };

    const group = dayGroupsMap.get(log.localDate);
    if (group) {
      group.entries.push(entry);
    } else {
      dayGroupsMap.set(log.localDate, {
        localDate: log.localDate,
        entries: [entry],
      });
    }
  }

  const byDish: DishStatRow[] = [...dishCounts.entries()]
    .map(([recipeId, info]) => {
      const recipe = recipeById.get(recipeId);
      return {
        recipeId,
        title: recipe?.title ?? "Удалённое блюдо",
        archived: recipe?.archived ?? false,
        count: info.count,
        lastLocalDate: info.lastLocalDate,
      };
    })
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.lastLocalDate !== a.lastLocalDate) {
        return b.lastLocalDate.localeCompare(a.lastLocalDate);
      }
      return a.title.localeCompare(b.title, "ru");
    });

  const byDay = [...dayGroupsMap.values()].sort((a, b) =>
    b.localDate.localeCompare(a.localDate),
  );

  return {
    totalMarks: periodLogs.length,
    uniqueDishes: dishCounts.size,
    byDish,
    byDay,
  };
}
