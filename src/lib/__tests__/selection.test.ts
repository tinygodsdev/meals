import { describe, expect, it } from "vitest";
import { STARTER_RECIPES } from "../../data/starterRecipes";
import type { MealLog, Recipe } from "../../types";
import {
  addDaysToLocalDate,
  formatRecencyLabel,
  isDateInPeriod,
} from "../dates";
import {
  buildHistoryMap,
  computePeriodStats,
  filterRecipes,
  findRecipesByExactIngredient,
  orderGalleryRecipes,
  pickNextThree,
  shuffleUnmarkedRecipes,
} from "../selection";
import { formatTimeLabel } from "../text";

describe("Search, filters, and formatting", () => {
  it("matches multi-word query case-insensitively across title and ingredients (Acceptance #2)", () => {
    const emptyHistory = buildHistoryMap([]);
    const found = filterRecipes(
      STARTER_RECIPES,
      {
        query: "тунец огур",
        maxEffort: null,
        category: null,
        mode: "all",
      },
      emptyHistory,
    );

    expect(found.map((r) => r.title).sort()).toEqual([
      "Салат с тунцом и фасолью",
      "Тост с тунцом и чеддером",
    ]);

    const onlySandwiches = filterRecipes(
      STARTER_RECIPES,
      {
        query: "тунец огур",
        maxEffort: null,
        category: "Сэндвичи",
        mode: "all",
      },
      emptyHistory,
    );
    expect(onlySandwiches.map((r) => r.title)).toEqual([
      "Тост с тунцом и чеддером",
    ]);

    const reset = filterRecipes(
      STARTER_RECIPES,
      {
        query: "",
        maxEffort: null,
        category: null,
        mode: "all",
      },
      emptyHistory,
    );
    expect(reset).toHaveLength(16);
  });

  it("normalizes е and ё in search and exact ingredient lookup", () => {
    const emptyHistory = buildHistoryMap([]);
    const honeyDishes = filterRecipes(
      STARTER_RECIPES,
      { query: "мед", maxEffort: null, category: null, mode: "all" },
      emptyHistory,
    );
    expect(honeyDishes.length).toBeGreaterThanOrEqual(4);

    const related = findRecipesByExactIngredient(
      STARTER_RECIPES,
      "  Мед  ",
      "starter-yogurt-honey-nuts",
    );
    expect(related.some((r) => r.id === "starter-brie-pear-toast")).toBe(true);
    expect(related.some((r) => r.id === "starter-yogurt-honey-nuts")).toBe(false);
  });

  it("filters by max effort cumulatively (level 2 includes 0, 1, 2 and excludes 3)", () => {
    const emptyHistory = buildHistoryMap([]);
    const max2 = filterRecipes(
      STARTER_RECIPES,
      { query: "", maxEffort: 2, category: null, mode: "all" },
      emptyHistory,
    );
    expect(max2.every((r) => r.effort <= 2)).toBe(true);
    expect(max2.some((r) => r.effort === 0)).toBe(true);
    expect(max2.some((r) => r.effort === 1)).toBe(true);
    expect(max2.some((r) => r.effort === 2)).toBe(true);
    expect(max2.some((r) => r.id === "starter-quick-ramen")).toBe(false);
  });

  it("formats time labels properly and never turns unknown time into 0", () => {
    expect(formatTimeLabel(3, 20)).toBe("3 мин работы · 20 мин всего");
    expect(formatTimeLabel(4, 4)).toBe("4 мин");
    expect(formatTimeLabel(5, null)).toBe("5 мин работы");
    expect(formatTimeLabel(null, 15)).toBe("15 мин всего");
    expect(formatTimeLabel(null, null)).toBeNull();
  });
});

describe("Diversity ordering and Suggest Three", () => {
  it("shuffles unmarked recipes deterministically per seed and spreads categories", () => {
    const firstRun = shuffleUnmarkedRecipes(STARTER_RECIPES, 123456);
    const secondRun = shuffleUnmarkedRecipes(STARTER_RECIPES, 123456);
    const otherDay = shuffleUnmarkedRecipes(STARTER_RECIPES, 987654);

    expect(firstRun.map((r) => r.id)).toEqual(secondRun.map((r) => r.id));
    expect(firstRun.map((r) => r.id)).not.toEqual(otherDay.map((r) => r.id));

    // Starter list begins with 7 sandwiches in a row; shuffled result should not clump 5 sandwiches up front
    const firstFourAllSandwiches = firstRun
      .slice(0, 4)
      .every((r) => r.categories.includes("Сэндвичи"));
    expect(firstFourAllSandwiches).toBe(false);
  });

  it("interleaves unmarked and oldest-eaten-first in default mode", () => {
    const subset = STARTER_RECIPES.slice(0, 5);
    const logs: MealLog[] = [
      {
        id: "l1",
        recipeId: subset[0].id,
        eatenAt: "2026-12-20T12:00:00.000Z",
        localDate: "2026-12-20",
      },
      {
        id: "l2",
        recipeId: subset[1].id,
        eatenAt: "2026-12-28T12:00:00.000Z",
        localDate: "2026-12-28",
      },
    ];
    const historyMap = buildHistoryMap(logs);
    const ordered = orderGalleryRecipes(subset, historyMap, "all", 42);

    // Positions 0, 2, 4 are unmarked; positions 1, 3 are with-history (oldest first)
    expect(historyMap.has(ordered[0].id)).toBe(false);
    expect(ordered[1].id).toBe(subset[0].id); // 2026-12-20 (older)
    expect(historyMap.has(ordered[2].id)).toBe(false);
    expect(ordered[3].id).toBe(subset[1].id); // 2026-12-28 (newer)
    expect(historyMap.has(ordered[4].id)).toBe(false);
  });

  it("shows only dishes with history oldest-first in long_ago mode", () => {
    const logs: MealLog[] = [
      {
        id: "l1",
        recipeId: "starter-fish-burger",
        eatenAt: "2026-12-25T18:00:00.000Z",
        localDate: "2026-12-25",
      },
      {
        id: "l2",
        recipeId: "starter-quick-ramen",
        eatenAt: "2026-12-10T18:00:00.000Z",
        localDate: "2026-12-10",
      },
    ];
    const historyMap = buildHistoryMap(logs);
    const filtered = filterRecipes(
      STARTER_RECIPES,
      { query: "", maxEffort: null, category: null, mode: "long_ago" },
      historyMap,
    );
    const ordered = orderGalleryRecipes(filtered, historyMap, "long_ago", 42);

    expect(ordered.map((r) => r.id)).toEqual([
      "starter-quick-ramen",
      "starter-fish-burger",
    ]);
  });

  it("Suggest Three returns 3 then 2 without repeats on 5 dishes and prefers distinct categories (Acceptance #3)", () => {
    const fiveDishes: Recipe[] = [
      STARTER_RECIPES.find((r) => r.id === "starter-balkan-toast")!, // Сэндвичи
      STARTER_RECIPES.find((r) => r.id === "starter-sprats-sandwich")!, // Сэндвичи
      STARTER_RECIPES.find((r) => r.id === "starter-fish-and-chips")!, // Горячее
      STARTER_RECIPES.find((r) => r.id === "starter-tuna-bean-salad")!, // Салаты
      STARTER_RECIPES.find((r) => r.id === "starter-granola-oat-milk")!, // Завтраки
    ];

    const batch1 = pickNextThree(fiveDishes, []);
    expect(batch1.picked).toHaveLength(3);
    expect(batch1.exhausted).toBe(false);
    expect(batch1.remainingCount).toBe(2);

    // All 3 picked items should come from distinct categories
    const batch1PrimaryCats = new Set(batch1.picked.map((r) => r.categories[0]));
    expect(batch1PrimaryCats.size).toBe(3);

    const batch2 = pickNextThree(fiveDishes, batch1.nextShownIds);
    expect(batch2.picked).toHaveLength(2);
    expect(batch2.exhausted).toBe(false);
    expect(batch2.remainingCount).toBe(0);

    const allShownIds = [...batch1.picked, ...batch2.picked].map((r) => r.id);
    expect(new Set(allShownIds).size).toBe(5);

    const batch3 = pickNextThree(fiveDishes, batch2.nextShownIds);
    expect(batch3.picked).toHaveLength(0);
    expect(batch3.exhausted).toBe(true);
  });
});

describe("History, recency, and period boundaries", () => {
  it("recomputes totals, unique count, and recency after deleting latest log (Acceptance #4)", () => {
    const logs: MealLog[] = [
      {
        id: "a1",
        recipeId: "starter-balkan-toast",
        eatenAt: "2026-12-20T12:00:00.000Z",
        localDate: "2026-12-20",
      },
      {
        id: "a2",
        recipeId: "starter-balkan-toast",
        eatenAt: "2026-12-30T14:00:00.000Z",
        localDate: "2026-12-30",
      },
      {
        id: "b1",
        recipeId: "starter-quick-ramen",
        eatenAt: "2026-12-29T19:00:00.000Z",
        localDate: "2026-12-29",
      },
    ];

    const statsBefore = computePeriodStats(logs, STARTER_RECIPES, "30d", "2026-12-30");
    expect(statsBefore.totalMarks).toBe(3);
    expect(statsBefore.uniqueDishes).toBe(2);
    expect(statsBefore.byDish[0].recipeId).toBe("starter-balkan-toast");
    expect(statsBefore.byDish[0].count).toBe(2);

    // Delete latest entry of first dish (a2)
    const remainingLogs = logs.filter((l) => l.id !== "a2");
    const statsAfter = computePeriodStats(
      remainingLogs,
      STARTER_RECIPES,
      "30d",
      "2026-12-30",
    );
    expect(statsAfter.totalMarks).toBe(2);
    expect(statsAfter.uniqueDishes).toBe(2);

    const historyAfter = buildHistoryMap(remainingLogs);
    const balkanSummary = historyAfter.get("starter-balkan-toast");
    expect(balkanSummary?.count).toBe(1);
    expect(balkanSummary?.lastLocalDate).toBe("2026-12-20");
    expect(formatRecencyLabel(balkanSummary!.lastLocalDate, "2026-12-30")).toBe(
      "10 дней назад",
    );
  });

  it("enforces exact 7-day and 30-day boundaries and midnight rollover (Acceptance #5)", () => {
    const today = "2026-12-30";
    expect(isDateInPeriod("2026-12-30", "7d", today)).toBe(true);
    expect(isDateInPeriod("2026-12-24", "7d", today)).toBe(true);
    expect(isDateInPeriod("2026-12-23", "7d", today)).toBe(false);

    expect(isDateInPeriod("2026-12-24", "30d", today)).toBe(true);
    expect(isDateInPeriod("2026-12-23", "30d", today)).toBe(true);
    expect(isDateInPeriod("2026-12-01", "30d", today)).toBe(true);
    expect(isDateInPeriod("2026-11-30", "30d", today)).toBe(false);

    // Crossing midnight to 2026-12-31
    const afterMidnight = addDaysToLocalDate(today, 1);
    expect(afterMidnight).toBe("2026-12-31");
    expect(isDateInPeriod("2026-12-24", "7d", afterMidnight)).toBe(false);
    expect(isDateInPeriod("2026-12-25", "7d", afterMidnight)).toBe(true);

    // Recency shifts cleanly across midnight
    expect(formatRecencyLabel("2026-12-30", "2026-12-30")).toBe("Сегодня");
    expect(formatRecencyLabel("2026-12-30", "2026-12-31")).toBe("Вчера");
    expect(formatRecencyLabel("2026-12-22", "2026-12-30")).toBe("8 дней назад");
    expect(formatRecencyLabel("2026-12-27", "2026-12-30")).toBe("3 дня назад");
    expect(formatRecencyLabel(null, "2026-12-30")).toBe("Ещё нет отметок");
  });
});
