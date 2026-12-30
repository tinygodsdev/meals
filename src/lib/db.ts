import { STARTER_RECIPES } from "../data/starterRecipes";
import type {
  BackupFileV1,
  BackupPhotoEntry,
  DailyShuffleState,
  EffortLevel,
  MealLog,
  Recipe,
  StoredPhoto,
} from "../types";
import { getLocalDateString } from "./dates";
import { base64ToBytes, bytesToBase64 } from "./images";

const DB_NAME = "home-menu-db";
const DB_VERSION = 1;

const STORE_RECIPES = "recipes";
const STORE_LOGS = "logs";
const STORE_PHOTOS = "photos";
const STORE_META = "meta";

interface MetaRecord {
  key: string;
  value: unknown;
}

export interface LoadedAppData {
  recipes: Recipe[];
  logs: MealLog[];
  photos: Map<string, StoredPhoto>;
  dailySeed: number;
}

export function openDatabase(dbName: string = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_RECIPES)) {
        db.createObjectStore(STORE_RECIPES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_LOGS)) {
        const logStore = db.createObjectStore(STORE_LOGS, { keyPath: "id" });
        logStore.createIndex("recipeId", "recipeId", { unique: false });
        logStore.createIndex("localDate", "localDate", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: "recipeId" });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: "key" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        request.error ??
          new Error("Не удалось открыть локальное хранилище IndexedDB."),
      );
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Ошибка чтения IndexedDB."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Ошибка записи в IndexedDB."));
    tx.onabort = () => reject(tx.error ?? new Error("Транзакция IndexedDB прервана."));
  });
}

function randomSeed(): number {
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] || 1;
  }
  return Math.floor(Math.random() * 0xffffffff) || 1;
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function initializeAndLoad(
  todayLocalDate: string = getLocalDateString(),
  dbName: string = DB_NAME,
): Promise<LoadedAppData> {
  const db = await openDatabase(dbName);
  try {
    // One-time atomic seeding
    const seedTx = db.transaction([STORE_META, STORE_RECIPES], "readwrite");
    const metaStore = seedTx.objectStore(STORE_META);
    const seededMeta = (await reqToPromise(metaStore.get("seeded"))) as
      | MetaRecord
      | undefined;

    if (!seededMeta || seededMeta.value !== true) {
      const recipeStore = seedTx.objectStore(STORE_RECIPES);
      for (const starter of STARTER_RECIPES) {
        recipeStore.put(starter);
      }
      metaStore.put({ key: "seeded", value: true });
      metaStore.put({ key: "seededVersion", value: 1 });
    }

    const shuffleMeta = (await reqToPromise(metaStore.get("dailyShuffle"))) as
      | MetaRecord
      | undefined;
    let shuffleState = shuffleMeta?.value as DailyShuffleState | undefined;
    if (!shuffleState || shuffleState.date !== todayLocalDate) {
      shuffleState = { date: todayLocalDate, seed: randomSeed() };
      metaStore.put({ key: "dailyShuffle", value: shuffleState });
    }

    await txDone(seedTx);

    // Load all stores
    const readTx = db.transaction(
      [STORE_RECIPES, STORE_LOGS, STORE_PHOTOS],
      "readonly",
    );
    const [recipes, logs, photoRows] = await Promise.all([
      reqToPromise<Recipe[]>(readTx.objectStore(STORE_RECIPES).getAll()),
      reqToPromise<MealLog[]>(readTx.objectStore(STORE_LOGS).getAll()),
      reqToPromise<StoredPhoto[]>(readTx.objectStore(STORE_PHOTOS).getAll()),
    ]);
    await txDone(readTx);

    const photos = new Map<string, StoredPhoto>();
    for (const row of photoRows) {
      const normalizedBytes =
        row.bytes instanceof Uint8Array
          ? row.bytes
          : new Uint8Array(row.bytes as ArrayBufferLike);
      photos.set(row.recipeId, { ...row, bytes: normalizedBytes });
    }

    return {
      recipes,
      logs,
      photos,
      dailySeed: shuffleState.seed,
    };
  } finally {
    db.close();
  }
}

export async function saveRecipeWithPhoto(
  recipe: Recipe,
  photoAction:
    | { type: "keep" }
    | { type: "set"; bytes: Uint8Array; mimeType: string }
    | { type: "remove" },
  dbName: string = DB_NAME,
): Promise<StoredPhoto | null> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction([STORE_RECIPES, STORE_PHOTOS], "readwrite");
    tx.objectStore(STORE_RECIPES).put(recipe);

    let savedPhoto: StoredPhoto | null = null;
    const photoStore = tx.objectStore(STORE_PHOTOS);
    if (photoAction.type === "set") {
      savedPhoto = {
        recipeId: recipe.id,
        bytes: photoAction.bytes,
        mimeType: photoAction.mimeType,
        updatedAt: new Date().toISOString(),
      };
      photoStore.put(savedPhoto);
    } else if (photoAction.type === "remove") {
      photoStore.delete(recipe.id);
    }

    await txDone(tx);
    return savedPhoto;
  } finally {
    db.close();
  }
}

export async function putRecipe(
  recipe: Recipe,
  dbName: string = DB_NAME,
): Promise<void> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction([STORE_RECIPES], "readwrite");
    tx.objectStore(STORE_RECIPES).put(recipe);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function addMealLog(
  log: MealLog,
  dbName: string = DB_NAME,
): Promise<void> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction([STORE_LOGS], "readwrite");
    tx.objectStore(STORE_LOGS).put(log);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function deleteMealLog(
  logId: string,
  dbName: string = DB_NAME,
): Promise<void> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction([STORE_LOGS], "readwrite");
    tx.objectStore(STORE_LOGS).delete(logId);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function exportBackup(dbName: string = DB_NAME): Promise<BackupFileV1> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction([STORE_RECIPES, STORE_LOGS, STORE_PHOTOS], "readonly");
    const [recipes, logs, photoRows] = await Promise.all([
      reqToPromise<Recipe[]>(tx.objectStore(STORE_RECIPES).getAll()),
      reqToPromise<MealLog[]>(tx.objectStore(STORE_LOGS).getAll()),
      reqToPromise<StoredPhoto[]>(tx.objectStore(STORE_PHOTOS).getAll()),
    ]);
    await txDone(tx);

    const photos: BackupPhotoEntry[] = [];
    for (const row of photoRows) {
      const normalizedBytes =
        row.bytes instanceof Uint8Array
          ? row.bytes
          : new Uint8Array(row.bytes as ArrayBufferLike);
      const dataBase64 = bytesToBase64(normalizedBytes);
      photos.push({
        recipeId: row.recipeId,
        mimeType: row.mimeType || "image/webp",
        dataBase64,
        updatedAt: row.updatedAt,
      });
    }

    return {
      format: "home-menu-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      recipes,
      logs,
      photos,
    };
  } finally {
    db.close();
  }
}

export interface BackupValidationResult {
  valid: true;
  data: BackupFileV1;
  summary: {
    totalRecipes: number;
    archivedRecipes: number;
    totalLogs: number;
    totalPhotos: number;
  };
}

export interface BackupValidationError {
  valid: false;
  error: string;
}

function isValidEffort(val: unknown): val is EffortLevel {
  return val === 0 || val === 1 || val === 2 || val === 3;
}

export function validateBackupJson(
  rawText: string,
): BackupValidationResult | BackupValidationError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      error: "Файл повреждён или не является корректным JSON.",
    };
  }

  if (!parsed || typeof parsed !== "object") {
    return { valid: false, error: "Неверная структура файла резервной копии." };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== "home-menu-backup") {
    return {
      valid: false,
      error: "Это не файл резервной копии «Домашнего меню».",
    };
  }

  if (obj.version !== 1) {
    return {
      valid: false,
      error: `Неподдерживаемая версия резервной копии (${String(obj.version)}).`,
    };
  }

  if (!Array.isArray(obj.recipes) || !Array.isArray(obj.logs) || !Array.isArray(obj.photos)) {
    return {
      valid: false,
      error: "В файле отсутствуют обязательные разделы (рецепты, история или фото).",
    };
  }

  for (const r of obj.recipes) {
    if (!r || typeof r !== "object") {
      return { valid: false, error: "Обнаружена повреждённая запись рецепта." };
    }
    const rec = r as Record<string, unknown>;
    if (
      typeof rec.id !== "string" ||
      !rec.id.trim() ||
      typeof rec.title !== "string" ||
      !rec.title.trim() ||
      !isValidEffort(rec.effort) ||
      !Array.isArray(rec.ingredients) ||
      !Array.isArray(rec.steps) ||
      !Array.isArray(rec.categories) ||
      !Array.isArray(rec.equipment) ||
      typeof rec.archived !== "boolean"
    ) {
      return {
        valid: false,
        error: "Один из рецептов в файле имеет некорректный формат.",
      };
    }
  }

  for (const l of obj.logs) {
    if (!l || typeof l !== "object") {
      return { valid: false, error: "Обнаружена повреждённая запись истории." };
    }
    const log = l as Record<string, unknown>;
    if (
      typeof log.id !== "string" ||
      typeof log.recipeId !== "string" ||
      typeof log.eatenAt !== "string" ||
      typeof log.localDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(log.localDate)
    ) {
      return {
        valid: false,
        error: "Одна из записей истории имеет некорректный формат.",
      };
    }
  }

  for (const p of obj.photos) {
    if (!p || typeof p !== "object") {
      return { valid: false, error: "Обнаружена повреждённая запись фотографии." };
    }
    const photo = p as Record<string, unknown>;
    if (
      typeof photo.recipeId !== "string" ||
      typeof photo.mimeType !== "string" ||
      typeof photo.dataBase64 !== "string"
    ) {
      return {
        valid: false,
        error: "Одна из фотографий в файле имеет некорректный формат.",
      };
    }
    // Verify base64 decodes cleanly
    try {
      atob(photo.dataBase64);
    } catch {
      return {
        valid: false,
        error: "Данные одной из фотографий повреждены.",
      };
    }
  }

  const data = obj as unknown as BackupFileV1;
  const archivedRecipes = data.recipes.filter((r) => r.archived).length;

  return {
    valid: true,
    data,
    summary: {
      totalRecipes: data.recipes.length,
      archivedRecipes,
      totalLogs: data.logs.length,
      totalPhotos: data.photos.length,
    },
  };
}

export async function restoreFromBackup(
  backup: BackupFileV1,
  dbName: string = DB_NAME,
): Promise<void> {
  // Decode all blobs BEFORE opening the write transaction so any decoding error
  // fails cleanly without touching IndexedDB.
  const decodedPhotos: StoredPhoto[] = backup.photos.map((entry) => ({
    recipeId: entry.recipeId,
    bytes: base64ToBytes(entry.dataBase64),
    mimeType: entry.mimeType,
    updatedAt: entry.updatedAt ?? new Date().toISOString(),
  }));

  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction(
      [STORE_RECIPES, STORE_LOGS, STORE_PHOTOS, STORE_META],
      "readwrite",
    );

    const recipeStore = tx.objectStore(STORE_RECIPES);
    const logStore = tx.objectStore(STORE_LOGS);
    const photoStore = tx.objectStore(STORE_PHOTOS);
    const metaStore = tx.objectStore(STORE_META);

    recipeStore.clear();
    logStore.clear();
    photoStore.clear();

    for (const recipe of backup.recipes) {
      recipeStore.put(recipe);
    }
    for (const log of backup.logs) {
      logStore.put(log);
    }
    for (const photo of decodedPhotos) {
      photoStore.put(photo);
    }

    metaStore.put({ key: "seeded", value: true });
    metaStore.put({ key: "seededVersion", value: 1 });

    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function resetDatabaseToSeed(
  todayLocalDate: string = getLocalDateString(),
  dbName: string = DB_NAME,
): Promise<void> {
  const db = await openDatabase(dbName);
  try {
    const tx = db.transaction(
      [STORE_RECIPES, STORE_LOGS, STORE_PHOTOS, STORE_META],
      "readwrite",
    );

    const recipeStore = tx.objectStore(STORE_RECIPES);
    const logStore = tx.objectStore(STORE_LOGS);
    const photoStore = tx.objectStore(STORE_PHOTOS);
    const metaStore = tx.objectStore(STORE_META);

    recipeStore.clear();
    logStore.clear();
    photoStore.clear();
    metaStore.clear();

    for (const starter of STARTER_RECIPES) {
      recipeStore.put(starter);
    }

    metaStore.put({ key: "seeded", value: true });
    metaStore.put({ key: "seededVersion", value: 1 });
    metaStore.put({
      key: "dailyShuffle",
      value: { date: todayLocalDate, seed: randomSeed() } satisfies DailyShuffleState,
    });

    await txDone(tx);
  } finally {
    db.close();
  }
}
