import { useEffect, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Pencil,
  X,
} from "lucide-react";
import type { Recipe, StoredPhoto } from "../types";
import { EFFORT_LABELS } from "../types";
import { formatRecencyLabel } from "../lib/dates";
import {
  findRecipesByExactIngredient,
  type RecipeHistorySummary,
} from "../lib/selection";
import { formatMarksCount, formatTimeLabel } from "../lib/text";
import { DishPhoto } from "./DishPhoto";
import { EffortMeter } from "./Icons";

interface RecipeDetailViewProps {
  recipe: Recipe;
  allRecipes: Recipe[];
  summary?: RecipeHistorySummary;
  photos: Map<string, StoredPhoto>;
  todayLocalDate: string;
  isCooldown: boolean;
  onBack: () => void;
  onEat: (recipe: Recipe) => void;
  onEdit: (recipeId: string) => void;
  onDuplicate: (recipe: Recipe) => void;
  onToggleArchive: (recipe: Recipe) => void;
  onOpenRecipe: (recipeId: string) => void;
}

export function RecipeDetailView({
  recipe,
  allRecipes,
  summary,
  photos,
  todayLocalDate,
  isCooldown,
  onBack,
  onEat,
  onEdit,
  onDuplicate,
  onToggleArchive,
  onOpenRecipe,
}: RecipeDetailViewProps) {
  const [selectedIngredient, setSelectedIngredient] = useState<string | null>(
    null,
  );

  useEffect(() => {
    setSelectedIngredient(null);
  }, [recipe.id]);

  useEffect(() => {
    if (!selectedIngredient) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedIngredient(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedIngredient]);

  const timeText = formatTimeLabel(recipe.activeMinutes, recipe.totalMinutes);
  const count = summary?.count ?? 0;
  const recency = formatRecencyLabel(
    summary?.lastLocalDate ?? null,
    todayLocalDate,
  );

  const relatedRecipes = selectedIngredient
    ? findRecipesByExactIngredient(allRecipes, selectedIngredient, recipe.id)
    : [];

  return (
    <main className="container detail-wrap">
      <div className="detail-nav">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>К меню</span>
        </button>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onEdit(recipe.id)}
        >
          <Pencil size={15} aria-hidden="true" />
          <span>Изменить</span>
        </button>
      </div>

      <article className="detail-grid">
        <div>
          <div className="detail-hero">
            <DishPhoto
              recipe={recipe}
              customPhoto={photos.get(recipe.id)}
              loading="eager"
            />
          </div>

          <div className="detail-eyebrow">
            {recipe.categories.length > 0 && (
              <span>{recipe.categories.join(" · ")}</span>
            )}
            {recipe.archived && <span className="archived-pill">В архиве</span>}
          </div>

          <h1 className="detail-title">{recipe.title}</h1>

          {timeText && (
            <p className="detail-time">
              <Clock size={18} aria-hidden="true" />
              <span>{timeText}</span>
            </p>
          )}

          <div className="detail-tools">
            <EffortMeter level={recipe.effort} />
            <span>{EFFORT_LABELS[recipe.effort]}</span>
            <span>
              ·{" "}
              {recipe.equipment.length > 0
                ? recipe.equipment.join(", ")
                : "Без техники"}
            </span>
          </div>

          <div className="detail-summary-box">
            <div className="detail-summary-text">
              За всё время · {formatMarksCount(count)}
              <span className="detail-summary-sub">{recency}</span>
            </div>

            <button
              type="button"
              className={`eat-btn ${isCooldown ? "just-eaten" : ""}`}
              disabled={isCooldown}
              onClick={() => onEat(recipe)}
            >
              <Check size={17} strokeWidth={2.5} aria-hidden="true" />
              <span>{isCooldown ? "Готово" : "Съел"}</span>
            </button>
          </div>
        </div>

        <div>
          <section aria-labelledby="ingredients-heading">
            <h2 id="ingredients-heading" className="detail-section-title">
              На одну порцию
            </h2>
            <p className="ingredient-hint">
              Нажмите на продукт, чтобы увидеть другие блюда с ним.
            </p>
            <ul className="ingredient-list">
              {recipe.ingredients.map((item, idx) => (
                <li key={`${item.name}-${idx}`} className="ingredient-row">
                  <button
                    type="button"
                    className="ingredient-row-btn"
                    onClick={() => setSelectedIngredient(item.name)}
                  >
                    <span className="ingredient-row-name">{item.name}</span>
                    <span className="ingredient-row-meta">
                      {item.amount ?? ""}
                      {item.optional && (
                        <span className="ingredient-row-opt">по желанию</span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {recipe.steps.length > 0 && (
            <section aria-labelledby="steps-heading">
              <h2 id="steps-heading" className="detail-section-title spaced">
                Как приготовить
              </h2>
              {recipe.steps.length === 1 ? (
                <p className="single-step-text">{recipe.steps[0]}</p>
              ) : (
                <ol className="steps-list">
                  {recipe.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              )}
            </section>
          )}

          <div className="detail-secondary-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onDuplicate(recipe)}
            >
              <Copy size={15} aria-hidden="true" />
              <span>Дублировать</span>
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onToggleArchive(recipe)}
            >
              {recipe.archived ? (
                <>
                  <ArchiveRestore size={15} aria-hidden="true" />
                  <span>Восстановить из архива</span>
                </>
              ) : (
                <>
                  <Archive size={15} aria-hidden="true" />
                  <span>В архив</span>
                </>
              )}
            </button>
          </div>
        </div>
      </article>

      {selectedIngredient && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="related-modal-title"
          onClick={() => setSelectedIngredient(null)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="related-modal-title" className="modal-title">
                Другие рецепты с «{selectedIngredient}»
              </h2>
              <button
                type="button"
                className="header-icon-btn"
                aria-label="Закрыть"
                onClick={() => setSelectedIngredient(null)}
              >
                <X size={20} />
              </button>
            </div>

            {relatedRecipes.length === 0 ? (
              <p className="modal-body-text">
                Пока в активном меню нет других рецептов с продуктом «
                {selectedIngredient}».
              </p>
            ) : (
              <ul className="related-list">
                {relatedRecipes.map((rel) => {
                  const t = formatTimeLabel(rel.activeMinutes, rel.totalMinutes);
                  return (
                    <li key={rel.id}>
                      <button
                        type="button"
                        className="related-item-btn"
                        onClick={() => {
                          setSelectedIngredient(null);
                          onOpenRecipe(rel.id);
                        }}
                      >
                        <div className="related-thumb">
                          <DishPhoto
                            recipe={rel}
                            customPhoto={photos.get(rel.id)}
                            loading="eager"
                          />
                        </div>
                        <div className="related-info">
                          <div className="related-title">{rel.title}</div>
                          <div className="related-meta">
                            {EFFORT_LABELS[rel.effort]}
                            {t ? ` · ${t}` : ""}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
