import type { Ingredient } from "../types";

export function normalizeText(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/ё/g, "е");
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 >= 11 && mod100 <= 19) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

export function formatTimeLabel(
  activeMinutes: number | null,
  totalMinutes: number | null,
): string | null {
  const hasActive = typeof activeMinutes === "number" && Number.isFinite(activeMinutes);
  const hasTotal = typeof totalMinutes === "number" && Number.isFinite(totalMinutes);

  if (hasActive && hasTotal) {
    if (activeMinutes === totalMinutes) {
      return `${totalMinutes} мин`;
    }
    return `${activeMinutes} мин работы · ${totalMinutes} мин всего`;
  }
  if (hasActive) {
    return `${activeMinutes} мин работы`;
  }
  if (hasTotal) {
    return `${totalMinutes} мин всего`;
  }
  return null;
}

export function formatCardIngredients(ingredients: Ingredient[], maxCount = 4): string {
  const main = ingredients.filter((i) => !i.optional);
  const source = main.length > 0 ? main : ingredients;
  return source
    .slice(0, maxCount)
    .map((item, idx) => (idx === 0 ? item.name : item.name.toLowerCase()))
    .join(" · ");
}

export function formatMarksCount(count: number): string {
  return `${count} ${pluralRu(count, "отметка", "отметки", "отметок")}`;
}

export function formatDishesCount(count: number): string {
  return `${count} ${pluralRu(count, "блюдо", "блюда", "блюд")}`;
}
