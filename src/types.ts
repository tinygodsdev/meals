export type EffortLevel = 0 | 1 | 2 | 3;

export interface Ingredient {
  name: string;
  amount?: string;
  optional?: boolean;
}

export type PhotoKind = "bundled" | "custom" | "none";

export interface Recipe {
  id: string;
  title: string;
  categories: string[];
  effort: EffortLevel;
  activeMinutes: number | null;
  totalMinutes: number | null;
  equipment: string[];
  ingredients: Ingredient[];
  steps: string[];
  photoKind: PhotoKind;
  bundledPhoto: string | null;
  archived: boolean;
  isStarter?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MealLog {
  id: string;
  recipeId: string;
  eatenAt: string; // ISO timestamp
  localDate: string; // YYYY-MM-DD in local calendar at time of logging
}

export interface StoredPhoto {
  recipeId: string;
  bytes: Uint8Array;
  mimeType: string;
  updatedAt: string;
}

export interface DailyShuffleState {
  date: string; // YYYY-MM-DD
  seed: number;
}

export type GalleryMode = "all" | "long_ago";

export type StatsPeriod = "7d" | "30d" | "all";

export interface GalleryFilters {
  query: string;
  maxEffort: EffortLevel | null;
  category: string | null;
  mode: GalleryMode;
}

export interface BackupPhotoEntry {
  recipeId: string;
  mimeType: string;
  dataBase64: string;
  updatedAt?: string;
}

export interface BackupFileV1 {
  format: "home-menu-backup";
  version: 1;
  exportedAt: string;
  recipes: Recipe[];
  logs: MealLog[];
  photos: BackupPhotoEntry[];
}

export const EFFORT_LABELS: Record<EffortLevel, string> = {
  0: "Достать и съесть",
  1: "Включить прибор",
  2: "Собрать",
  3: "Немного готовить",
};

export const EFFORT_SHORT_LABELS: Record<EffortLevel, string> = {
  0: "Достать и съесть",
  1: "Включить прибор",
  2: "Собрать",
  3: "Немного готовить",
};

export const DEFAULT_CATEGORIES = [
  "Сэндвичи",
  "Горячее",
  "Салаты",
  "Супы",
  "Завтраки",
] as const;

export const DEFAULT_EQUIPMENT = [
  "Тостер",
  "Аэрофритюрница",
  "Рисоварка",
  "Яйцеварка",
  "Плита",
  "Духовка",
] as const;
