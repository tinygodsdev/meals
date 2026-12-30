import { useEffect, useState } from "react";
import { Check, Clock, RotateCcw, Search, X } from "lucide-react";
import type {
  EffortLevel,
  GalleryFilters,
  Recipe,
  StoredPhoto,
} from "../types";
import { EFFORT_LABELS } from "../types";
import { formatRecencyLabel } from "../lib/dates";
import type { HistoryMap } from "../lib/selection";
import { formatCardIngredients, formatTimeLabel, normalizeText } from "../lib/text";
import { DishPhoto } from "./DishPhoto";
import { BuffetIcon, EffortMeter, type BuffetIconName } from "./Icons";

export interface SuggestSession {
  open: boolean;
  batch: Recipe[];
  shownIds: string[];
  exhausted: boolean;
  remainingCount: number;
}

interface GalleryViewProps {
  recipes: Recipe[];
  allActiveCount: number;
  hasAnyHistory: boolean;
  categories: string[];
  filters: GalleryFilters;
  historyMap: HistoryMap;
  photos: Map<string, StoredPhoto>;
  todayLocalDate: string;
  cooldownIds: Set<string>;
  suggest: SuggestSession;
  onChangeFilters: (next: Partial<GalleryFilters>) => void;
  onResetFilters: () => void;
  onOpenRecipe: (recipeId: string) => void;
  onEatRecipe: (recipe: Recipe) => void;
  onNextSuggest: () => void;
  onRestartSuggest: () => void;
  onCloseSuggest: () => void;
}

const PRIMARY_CATEGORIES: Array<{ label: string; icon: BuffetIconName }> = [
  { label: "Сэндвичи", icon: "sandwich" },
  { label: "Супы", icon: "soup" },
  { label: "Завтраки", icon: "sun" },
  { label: "Горячее", icon: "hot" },
  { label: "Салаты", icon: "leaf" },
];

export function GalleryView({
  recipes,
  allActiveCount,
  hasAnyHistory,
  categories,
  filters,
  historyMap,
  photos,
  todayLocalDate,
  cooldownIds,
  suggest,
  onChangeFilters,
  onResetFilters,
  onOpenRecipe,
  onEatRecipe,
  onNextSuggest,
  onRestartSuggest,
  onCloseSuggest,
}: GalleryViewProps) {
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);

  useEffect(() => {
    if (!filterDialogOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterDialogOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filterDialogOpen]);

  const primarySet = new Set(
    PRIMARY_CATEGORIES.map((c) => normalizeText(c.label)),
  );
  const extraCategories = categories.filter(
    (c) => !primarySet.has(normalizeText(c)),
  );

  const activeFilterCount =
    Number(filters.maxEffort !== null) + Number(filters.category !== null);
  const hasAnyFilter =
    filters.query.trim() !== "" ||
    filters.maxEffort !== null ||
    filters.category !== null;

  const visibleCards = suggest.open && !suggest.exhausted ? suggest.batch : recipes;

  return (
    <main className="container">
      <section className="gallery-bar" aria-label="Поиск и фильтры">
        <div className="search-filter-row">
          <div className="search-box">
            <Search size={18} aria-hidden="true" />
            <label htmlFor="dish-search" className="sr-only">
              Поиск по названию и продуктам
            </label>
            <input
              id="dish-search"
              type="search"
              className="search-input"
              placeholder="Блюдо или продукт"
              value={filters.query}
              onChange={(e) => onChangeFilters({ query: e.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
            {filters.query && (
              <button
                type="button"
                className="search-clear-btn"
                aria-label="Очистить поиск"
                onClick={() => onChangeFilters({ query: "" })}
              >
                <X size={16} />
              </button>
            )}
          </div>

          <button
            type="button"
            className="filter-trigger-btn"
            aria-label="Фильтры по усилию"
            onClick={() => setFilterDialogOpen(true)}
          >
            <BuffetIcon name="filters" size={19} />
            <span className="filter-btn-text">Фильтры</span>
            {activeFilterCount > 0 && (
              <span className="filter-badge">{activeFilterCount}</span>
            )}
          </button>
        </div>

        <div className="cats-grid" role="group" aria-label="Категория блюда">
          <button
            type="button"
            className="cat-btn"
            aria-pressed={filters.category === null}
            onClick={() => onChangeFilters({ category: null })}
          >
            <BuffetIcon name="grid" className="cat-ico" size={22} />
            <span>Все</span>
          </button>
          {PRIMARY_CATEGORIES.map((item) => {
            const pressed =
              filters.category !== null &&
              normalizeText(filters.category) === normalizeText(item.label);
            return (
              <button
                key={item.label}
                type="button"
                className="cat-btn"
                aria-pressed={pressed}
                onClick={() =>
                  onChangeFilters({ category: pressed ? null : item.label })
                }
              >
                <BuffetIcon name={item.icon} className="cat-ico" size={22} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {extraCategories.length > 0 && (
          <div className="extra-cats-row" role="group" aria-label="Свои категории">
            {extraCategories.map((cat) => {
              const pressed =
                filters.category !== null &&
                normalizeText(filters.category) === normalizeText(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  className="extra-cat-pill"
                  aria-pressed={pressed}
                  onClick={() =>
                    onChangeFilters({ category: pressed ? null : cat })
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        <div className="modes-row" role="group" aria-label="Порядок блюд">
          <button
            type="button"
            className="mode-btn"
            aria-pressed={filters.mode === "all"}
            onClick={() => onChangeFilters({ mode: "all" })}
          >
            Все
          </button>
          <button
            type="button"
            className="mode-btn"
            aria-pressed={filters.mode === "long_ago"}
            onClick={() => onChangeFilters({ mode: "long_ago" })}
          >
            Давно не ел
          </button>
          {hasAnyFilter && (
            <button
              type="button"
              className="reset-pill-btn"
              onClick={onResetFilters}
            >
              Сбросить
            </button>
          )}
        </div>
      </section>

      {suggest.open && (
        <section className="suggest-banner" aria-label="Подборка блюд">
          <div>
            <h2 className="suggest-banner-title">Подборка</h2>
            <p className="suggest-banner-sub">
              {suggest.exhausted
                ? "Все подходящие варианты из текущей выдачи уже показаны."
                : `Показано ${suggest.batch.length} из ${recipes.length} подходящих блюд`}
            </p>
          </div>
          <div className="suggest-banner-actions">
            {suggest.exhausted || suggest.remainingCount === 0 ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onRestartSuggest}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Начать заново</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={onNextSuggest}
              >
                <BuffetIcon name="dice" size={16} />
                <span>Ещё три</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onCloseSuggest}
            >
              <span>Все блюда</span>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {visibleCards.length === 0 ? (
        <section className="empty-state" aria-live="polite">
          {filters.mode === "long_ago" && !hasAnyHistory ? (
            <>
              <h2 className="empty-state-title">Пока нет истории отметок</h2>
              <p className="empty-state-text">
                Раздел «Давно не ел» показывает блюда, которые вы уже отмечали
                кнопкой «Съел». Сейчас все блюда доступны в общем меню.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onChangeFilters({ mode: "all" })}
              >
                Показать все блюда
              </button>
            </>
          ) : allActiveCount === 0 ? (
            <>
              <h2 className="empty-state-title">В меню пока нет активных блюд</h2>
              <p className="empty-state-text">
                Добавьте новое блюдо или восстановите рецепты из архива в настройках.
              </p>
            </>
          ) : (
            <>
              <h2 className="empty-state-title">Блюд не нашлось</h2>
              <p className="empty-state-text">
                По текущему запросу и фильтрам нет подходящих рецептов.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onResetFilters}
              >
                Сбросить поиск и фильтры
              </button>
            </>
          )}
        </section>
      ) : (
        <section className="dish-grid" aria-label="Галерея блюд">
          {visibleCards.map((recipe, index) => {
            const summary = historyMap.get(recipe.id);
            const recency = formatRecencyLabel(
              summary?.lastLocalDate ?? null,
              todayLocalDate,
            );
            const timeText = formatTimeLabel(
              recipe.activeMinutes,
              recipe.totalMinutes,
            );
            const isCooldown = cooldownIds.has(recipe.id);

            return (
              <article key={recipe.id} className="dish-card">
                <button
                  type="button"
                  className="dish-card-media-btn"
                  onClick={() => onOpenRecipe(recipe.id)}
                  aria-label={`Открыть рецепт: ${recipe.title}`}
                >
                  <DishPhoto
                    recipe={recipe}
                    customPhoto={photos.get(recipe.id)}
                    loading={index < 4 ? "eager" : "lazy"}
                  />
                </button>

                <EffortMeter
                  level={recipe.effort}
                  className="card-effort-badge"
                />

                <div className="dish-card-body">
                  <button
                    type="button"
                    className="dish-card-title-btn"
                    onClick={() => onOpenRecipe(recipe.id)}
                  >
                    <h2 className="dish-card-title">{recipe.title}</h2>
                  </button>

                  <p className="dish-card-ingredients">
                    {formatCardIngredients(recipe.ingredients, 4)}
                  </p>

                  <div className="dish-card-footer">
                    <div className="dish-card-meta-col">
                      {timeText && (
                        <span className="time-line">
                          <Clock size={14} aria-hidden="true" />
                          <span>{timeText}</span>
                        </span>
                      )}
                      <span
                        className={`recency-line ${recency === "Сегодня" ? "today" : ""}`}
                      >
                        {recency}
                      </span>
                    </div>

                    <button
                      type="button"
                      className={`eat-btn ${isCooldown ? "just-eaten" : ""}`}
                      disabled={isCooldown}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEatRecipe(recipe);
                      }}
                      aria-label={`Отметить, что съел «${recipe.title}»`}
                    >
                      <Check size={17} strokeWidth={2.5} aria-hidden="true" />
                      <span>{isCooldown ? "Готово" : "Съел"}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {filterDialogOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="filter-dialog-title"
          onClick={() => setFilterDialogOpen(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="filter-dialog-title" className="modal-title">
                Фильтры
              </h2>
              <button
                type="button"
                className="header-icon-btn"
                aria-label="Закрыть"
                onClick={() => setFilterDialogOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <fieldset className="filter-fieldset">
              <legend className="filter-legend">Максимум усилий</legend>
              <label className="radio-row">
                <input
                  type="radio"
                  name="max-effort"
                  checked={filters.maxEffort === null}
                  onChange={() => onChangeFilters({ maxEffort: null })}
                />
                <span>Любые усилия</span>
              </label>
              {([0, 1, 2, 3] as EffortLevel[]).map((level) => (
                <label key={level} className="radio-row">
                  <input
                    type="radio"
                    name="max-effort"
                    checked={filters.maxEffort === level}
                    onChange={() => onChangeFilters({ maxEffort: level })}
                  />
                  <span>
                    {level} · {EFFORT_LABELS[level]}
                  </span>
                </label>
              ))}
            </fieldset>

            <div className="field-group" style={{ marginBottom: 0 }}>
              <label htmlFor="modal-category-select" className="field-label">
                Категория
              </label>
              <select
                id="modal-category-select"
                className="input"
                value={filters.category ?? ""}
                onChange={(e) =>
                  onChangeFilters({
                    category: e.target.value === "" ? null : e.target.value,
                  })
                }
              >
                <option value="">Все категории</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onChangeFilters({ maxEffort: null, category: null });
                  setFilterDialogOpen(false);
                }}
              >
                Сбросить
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setFilterDialogOpen(false)}
              >
                Показать ({recipes.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
