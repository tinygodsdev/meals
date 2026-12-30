import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { MealLog, Recipe } from "../../types";
import {
  addMealLog,
  exportBackup,
  generateId,
  initializeAndLoad,
  putRecipe,
  resetDatabaseToSeed,
  restoreFromBackup,
  saveRecipeWithPhoto,
  validateBackupJson,
} from "../db";
import { buildHistoryMap, computePeriodStats } from "../selection";

function uniqueDbName(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describe("IndexedDB persistence, seeding, archive, and backup", () => {
  it("seeds 16 starter recipes once with zero logs and does not duplicate on reload (Acceptance #1)", async () => {
    const dbName = uniqueDbName("seed");
    const first = await initializeAndLoad("2026-12-30", dbName);
    expect(first.recipes).toHaveLength(16);
    expect(first.logs).toHaveLength(0);

    const second = await initializeAndLoad("2026-12-30", dbName);
    expect(second.recipes).toHaveLength(16);
    expect(second.dailySeed).toBe(first.dailySeed);

    // Next local day rotates daily shuffle seed
    const nextDay = await initializeAndLoad("2026-12-31", dbName);
    expect(nextDay.recipes).toHaveLength(16);
    expect(nextDay.dailySeed).not.toBe(first.dailySeed);
  });

  it("preserves history on rename/archive/restore and keeps duplicate history empty (Acceptance #6)", async () => {
    const dbName = uniqueDbName("lifecycle");
    const initial = await initializeAndLoad("2026-12-30", dbName);
    const target = initial.recipes.find((r) => r.id === "starter-balkan-toast")!;

    const log: MealLog = {
      id: generateId(),
      recipeId: target.id,
      eatenAt: "2026-12-30T12:00:00.000Z",
      localDate: "2026-12-30",
    };
    await addMealLog(log, dbName);

    // Rename & archive
    const renamedArchived: Recipe = {
      ...target,
      title: "Балканский тост с мятой",
      archived: true,
    };
    await putRecipe(renamedArchived, dbName);

    // Reload should NOT resurrect archived starter recipe or overwrite title
    const afterReload = await initializeAndLoad("2026-12-30", dbName);
    expect(afterReload.recipes).toHaveLength(16);
    const reloaded = afterReload.recipes.find((r) => r.id === target.id)!;
    expect(reloaded.title).toBe("Балканский тост с мятой");
    expect(reloaded.archived).toBe(true);

    const statsWhileArchived = computePeriodStats(
      afterReload.logs,
      afterReload.recipes,
      "all",
      "2026-12-30",
    );
    expect(statsWhileArchived.totalMarks).toBe(1);
    expect(statsWhileArchived.byDish[0].title).toBe("Балканский тост с мятой");
    expect(statsWhileArchived.byDish[0].archived).toBe(true);

    // Restore
    await putRecipe({ ...reloaded, archived: false }, dbName);
    const afterRestore = await initializeAndLoad("2026-12-30", dbName);
    const statsAfterRestore = computePeriodStats(
      afterRestore.logs,
      afterRestore.recipes,
      "all",
      "2026-12-30",
    );
    expect(statsAfterRestore.totalMarks).toBe(1);
    expect(statsAfterRestore.byDish[0].archived).toBe(false);

    // Duplicate has a new ID and 0 marks
    const duplicate: Recipe = {
      ...reloaded,
      id: generateId(),
      title: `${reloaded.title} (копия)`,
      archived: false,
    };
    await putRecipe(duplicate, dbName);
    const finalData = await initializeAndLoad("2026-12-30", dbName);
    const historyMap = buildHistoryMap(finalData.logs);
    expect(historyMap.get(duplicate.id)).toBeUndefined();
    expect(historyMap.get(target.id)?.count).toBe(1);
  });

  it("exports and restores full backup including custom photo, archive, and logs, and rejects corrupted files (Acceptance #7)", async () => {
    const sourceDb = uniqueDbName("source");
    const targetDb = uniqueDbName("target");

    const init = await initializeAndLoad("2026-12-30", sourceDb);
    // Archive one starter
    const toArchive = { ...init.recipes[0], archived: true };
    await putRecipe(toArchive, sourceDb);

    // Create custom recipe with custom photo
    const customId = generateId();
    const customRecipe: Recipe = {
      id: customId,
      title: "Домашний омлет",
      categories: ["Завтраки"],
      effort: 2,
      activeMinutes: 5,
      totalMinutes: 7,
      equipment: ["Плита"],
      ingredients: [{ name: "Яйца", amount: "2 шт." }],
      steps: ["Взбить и пожарить."],
      photoKind: "custom",
      bundledPhoto: null,
      archived: false,
      createdAt: "2026-12-30T09:00:00.000Z",
      updatedAt: "2026-12-30T09:00:00.000Z",
    };
    const fakePhotoBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    await saveRecipeWithPhoto(
      customRecipe,
      { type: "set", bytes: fakePhotoBytes, mimeType: "image/png" },
      sourceDb,
    );

    await addMealLog(
      {
        id: generateId(),
        recipeId: customId,
        eatenAt: "2026-12-30T09:15:00.000Z",
        localDate: "2026-12-30",
      },
      sourceDb,
    );

    // Export backup
    const backup = await exportBackup(sourceDb);
    const serialized = JSON.stringify(backup);

    // Validate valid backup
    const validation = validateBackupJson(serialized);
    expect(validation.valid).toBe(true);
    if (!validation.valid) throw new Error("Expected valid backup");
    expect(validation.summary.totalRecipes).toBe(17);
    expect(validation.summary.archivedRecipes).toBe(1);
    expect(validation.summary.totalLogs).toBe(1);
    expect(validation.summary.totalPhotos).toBe(1);

    // Restore into a brand-new clean DB
    await restoreFromBackup(validation.data, targetDb);
    const restored = await initializeAndLoad("2026-12-30", targetDb);

    expect(restored.recipes).toHaveLength(17);
    expect(restored.recipes.filter((r) => r.archived)).toHaveLength(1);
    expect(restored.logs).toHaveLength(1);
    const restoredPhoto = restored.photos.get(customId);
    expect(restoredPhoto).toBeDefined();
    expect(restoredPhoto?.mimeType).toBe("image/png");
    expect(Array.from(restoredPhoto!.bytes)).toEqual(Array.from(fakePhotoBytes));

    // Corrupted files fail validation and never alter existing DB
    expect(validateBackupJson("{broken json").valid).toBe(false);
    expect(
      validateBackupJson(JSON.stringify({ format: "other", version: 1 })).valid,
    ).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({
          format: "home-menu-backup",
          version: 99,
          recipes: [],
          logs: [],
          photos: [],
        }),
      ).valid,
    ).toBe(false);

    const stillIntact = await initializeAndLoad("2026-12-30", targetDb);
    expect(stillIntact.recipes).toHaveLength(17);
    expect(stillIntact.logs).toHaveLength(1);
  });

  it("resets local database cleanly back to starter seed", async () => {
    const dbName = uniqueDbName("reset");
    const init = await initializeAndLoad("2026-12-30", dbName);

    // Mutate starter, add custom recipe + photo + log
    await putRecipe({ ...init.recipes[0], title: "Переименовано", archived: true }, dbName);
    const customId = generateId();
    await saveRecipeWithPhoto(
      {
        ...init.recipes[0],
        id: customId,
        title: "Своё блюдо",
        photoKind: "custom",
        bundledPhoto: null,
        archived: false,
      },
      { type: "set", bytes: new Uint8Array([1, 2, 3, 4]), mimeType: "image/webp" },
      dbName,
    );
    await addMealLog(
      {
        id: generateId(),
        recipeId: customId,
        eatenAt: "2026-12-30T10:00:00.000Z",
        localDate: "2026-12-30",
      },
      dbName,
    );

    await resetDatabaseToSeed("2026-12-30", dbName);
    const afterReset = await initializeAndLoad("2026-12-30", dbName);

    expect(afterReset.recipes).toHaveLength(16);
    expect(afterReset.recipes.every((r) => !r.archived)).toBe(true);
    expect(afterReset.recipes.some((r) => r.id === customId)).toBe(false);
    expect(afterReset.logs).toHaveLength(0);
    expect(afterReset.photos.size).toBe(0);
  });
});
