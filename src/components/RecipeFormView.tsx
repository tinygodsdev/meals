import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ImagePlus, Plus, Trash2 } from "lucide-react";
import type {
  EffortLevel,
  Ingredient,
  PhotoKind,
  Recipe,
  StoredPhoto,
} from "../types";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_EQUIPMENT,
  EFFORT_LABELS,
} from "../types";
import { compressImageFile } from "../lib/images";
import { normalizeText } from "../lib/text";
import { DishPhoto } from "./DishPhoto";

export type PhotoSaveAction =
  | { type: "keep" }
  | { type: "set"; bytes: Uint8Array; mimeType: string }
  | { type: "remove" };

interface RecipeFormViewProps {
  existingRecipe?: Recipe;
  existingPhoto?: StoredPhoto;
  ingredientSuggestions: string[];
  availableCategories: string[];
  onCancel: () => void;
  onSave: (recipe: Recipe, photoAction: PhotoSaveAction) => Promise<void>;
}

interface IngredientRowState {
  key: string;
  name: string;
  amount: string;
  optional: boolean;
}

function makeRowKey(): string {
  return `row-${Math.random().toString(36).slice(2, 9)}`;
}

function parseOptionalMinutes(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  if (!/^\d+$/.test(trimmed)) return "invalid";
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1440) return "invalid";
  return value;
}

export function RecipeFormView({
  existingRecipe,
  existingPhoto,
  ingredientSuggestions,
  availableCategories,
  onCancel,
  onSave,
}: RecipeFormViewProps) {
  const datalistId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(existingRecipe?.title ?? "");
  const [effort, setEffort] = useState<EffortLevel>(existingRecipe?.effort ?? 2);
  const [activeMinutesRaw, setActiveMinutesRaw] = useState(
    existingRecipe?.activeMinutes !== null && existingRecipe?.activeMinutes !== undefined
      ? String(existingRecipe.activeMinutes)
      : "",
  );
  const [totalMinutesRaw, setTotalMinutesRaw] = useState(
    existingRecipe?.totalMinutes !== null && existingRecipe?.totalMinutes !== undefined
      ? String(existingRecipe.totalMinutes)
      : "",
  );
  const [categories, setCategories] = useState<string[]>(
    existingRecipe?.categories ?? [],
  );
  const [customCategoryInput, setCustomCategoryInput] = useState("");
  const [equipment, setEquipment] = useState<string[]>(
    existingRecipe?.equipment ?? [],
  );
  const [customEquipmentInput, setCustomEquipmentInput] = useState("");
  const [ingredientRows, setIngredientRows] = useState<IngredientRowState[]>(() => {
    if (existingRecipe && existingRecipe.ingredients.length > 0) {
      return existingRecipe.ingredients.map((ing) => ({
        key: makeRowKey(),
        name: ing.name,
        amount: ing.amount ?? "",
        optional: Boolean(ing.optional),
      }));
    }
    return [{ key: makeRowKey(), name: "", amount: "", optional: false }];
  });
  const [stepsText, setStepsText] = useState(
    existingRecipe?.steps.join("\n") ?? "",
  );

  // Photo state
  const [photoKind, setPhotoKind] = useState<PhotoKind>(
    existingRecipe?.photoKind ?? "none",
  );
  const [bundledPhoto, setBundledPhoto] = useState<string | null>(
    existingRecipe?.bundledPhoto ?? null,
  );
  const [pendingPhoto, setPendingPhoto] = useState<{
    bytes: Uint8Array;
    mimeType: string;
  } | null>(null);
  const [photoAction, setPhotoAction] = useState<PhotoSaveAction>({ type: "keep" });
  const [photoProcessing, setPhotoProcessing] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Merge default + known + selected categories
  const categoryOptions = Array.from(
    new Set([...DEFAULT_CATEGORIES, ...availableCategories, ...categories]),
  );
  const equipmentOptions = Array.from(
    new Set([...DEFAULT_EQUIPMENT, ...equipment]),
  );

  const previewStoredPhoto: StoredPhoto | undefined = pendingPhoto
    ? {
        recipeId: existingRecipe?.id ?? "preview",
        bytes: pendingPhoto.bytes,
        mimeType: pendingPhoto.mimeType,
        updatedAt: "",
      }
    : photoKind === "custom"
      ? existingPhoto
      : undefined;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const toggleItem = (list: string[], value: string, setter: (v: string[]) => void) => {
    const key = normalizeText(value);
    const exists = list.some((item) => normalizeText(item) === key);
    if (exists) {
      setter(list.filter((item) => normalizeText(item) !== key));
    } else {
      setter([...list, value.trim()]);
    }
  };

  const addCustomCategory = () => {
    const trimmed = customCategoryInput.trim();
    if (!trimmed) return;
    if (!categories.some((c) => normalizeText(c) === normalizeText(trimmed))) {
      setCategories([...categories, trimmed]);
    }
    setCustomCategoryInput("");
  };

  const addCustomEquipment = () => {
    const trimmed = customEquipmentInput.trim();
    if (!trimmed) return;
    if (!equipment.some((e) => normalizeText(e) === normalizeText(trimmed))) {
      setEquipment([...equipment, trimmed]);
    }
    setCustomEquipmentInput("");
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setPhotoProcessing(true);
    try {
      const compressed = await compressImageFile(file);
      setPendingPhoto(compressed);
      setPhotoKind("custom");
      setBundledPhoto(null);
      setPhotoAction({
        type: "set",
        bytes: compressed.bytes,
        mimeType: compressed.mimeType,
      });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "Не удалось обработать фотографию.",
      );
    } finally {
      setPhotoProcessing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemovePhoto = () => {
    setPendingPhoto(null);
    setPhotoKind("none");
    setBundledPhoto(null);
    setPhotoAction({ type: "remove" });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setTimeError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError("Укажите название блюда.");
      return;
    }

    const cleanedIngredients: Ingredient[] = ingredientRows
      .map((row) => ({
        name: row.name.trim(),
        amount: row.amount.trim() || undefined,
        optional: row.optional || undefined,
      }))
      .filter((row) => row.name.length > 0);

    if (cleanedIngredients.length === 0) {
      setFormError("Добавьте хотя бы один продукт.");
      return;
    }

    const activeMinutes = parseOptionalMinutes(activeMinutesRaw);
    const totalMinutes = parseOptionalMinutes(totalMinutesRaw);

    if (activeMinutes === "invalid" || totalMinutes === "invalid") {
      setTimeError("Укажите время целым числом минут или оставьте поле пустым.");
      return;
    }

    if (
      activeMinutes !== null &&
      totalMinutes !== null &&
      totalMinutes < activeMinutes
    ) {
      setTimeError("Общее время не может быть меньше активного.");
      return;
    }

    const steps = stepsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const now = new Date().toISOString();
    const recipeToSave: Recipe = {
      id: existingRecipe?.id ?? "",
      title: trimmedTitle,
      categories,
      effort,
      activeMinutes,
      totalMinutes,
      equipment,
      ingredients: cleanedIngredients,
      steps,
      photoKind,
      bundledPhoto,
      archived: existingRecipe?.archived ?? false,
      isStarter: existingRecipe?.isStarter,
      createdAt: existingRecipe?.createdAt ?? now,
      updatedAt: now,
    };

    setSaving(true);
    try {
      await onSave(recipeToSave, photoAction);
    } catch (err) {
      // Preserve all unsaved input in form and report reason
      const message =
        err instanceof Error && err.message
          ? `Не удалось сохранить рецепт: ${err.message}`
          : "Не удалось сохранить рецепт в локальное хранилище. Проверьте свободное место в браузере.";
      setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="container form-wrap">
      <div className="detail-nav">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Назад</span>
        </button>
      </div>

      <form className="buffet-card" onSubmit={handleSubmit} noValidate>
        <h1 className="buffet-card-title">
          {existingRecipe ? "Редактировать рецепт" : "Новое блюдо"}
        </h1>

        {formError && (
          <div className="error-banner" role="alert">
            {formError}
          </div>
        )}

        <div className="field-group">
          <label htmlFor="recipe-title" className="field-label">
            Название блюда *
          </label>
          <input
            id="recipe-title"
            type="text"
            className="input"
            placeholder="Например, Тёплый сэндвич с сыром"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div className="field-group">
          <span className="field-label">Фотография</span>
          <div className="photo-upload-box">
            <div className="photo-preview-frame">
              <DishPhoto
                recipe={{
                  id: existingRecipe?.id ?? "preview",
                  title: title || "Фотография блюда",
                  photoKind,
                  bundledPhoto,
                }}
                customPhoto={previewStoredPhoto}
                loading="eager"
              />
            </div>
            <div className="photo-upload-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                id="recipe-photo-input"
                onChange={handlePhotoSelect}
              />
              <label htmlFor="recipe-photo-input" className="btn btn-sm">
                <ImagePlus size={16} aria-hidden="true" />
                <span>
                  {photoProcessing
                    ? "Сжимаем..."
                    : photoKind === "none"
                      ? "Выбрать фото"
                      : "Заменить фото"}
                </span>
              </label>

              {photoKind !== "none" && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger-outline"
                  onClick={handleRemovePhoto}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Убрать фото</span>
                </button>
              )}
            </div>
            <p className="field-help">
              Большие снимки автоматически сжимаются перед сохранением в браузере.
            </p>
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">Продукты на порцию *</span>
          <datalist id={datalistId}>
            {ingredientSuggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div className="ingredient-editor-list">
            {ingredientRows.map((row, idx) => (
              <div key={row.key} className="ingredient-editor-row">
                <input
                  type="text"
                  className="input"
                  list={datalistId}
                  placeholder="Продукт, например Хлеб"
                  aria-label={`Продукт ${idx + 1}`}
                  value={row.name}
                  onChange={(e) => {
                    const next = [...ingredientRows];
                    next[idx] = { ...row, name: e.target.value };
                    setIngredientRows(next);
                  }}
                />
                <input
                  type="text"
                  className="input"
                  placeholder="Количество (необязательно)"
                  aria-label={`Количество для продукта ${idx + 1}`}
                  value={row.amount}
                  onChange={(e) => {
                    const next = [...ingredientRows];
                    next[idx] = { ...row, amount: e.target.value };
                    setIngredientRows(next);
                  }}
                />
                <div className="ingredient-editor-controls">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={row.optional}
                      onChange={(e) => {
                        const next = [...ingredientRows];
                        next[idx] = { ...row, optional: e.target.checked };
                        setIngredientRows(next);
                      }}
                    />
                    <span>По желанию</span>
                  </label>
                  <button
                    type="button"
                    className="header-icon-btn"
                    aria-label={`Удалить продукт ${idx + 1}`}
                    disabled={ingredientRows.length === 1}
                    onClick={() =>
                      setIngredientRows(
                        ingredientRows.filter((_, i) => i !== idx),
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                setIngredientRows([
                  ...ingredientRows,
                  { key: makeRowKey(), name: "", amount: "", optional: false },
                ])
              }
            >
              <Plus size={16} aria-hidden="true" />
              <span>Добавить продукт</span>
            </button>
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">Уровень усилий</span>
          <div className="effort-grid" role="radiogroup" aria-label="Уровень усилий">
            {([0, 1, 2, 3] as EffortLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={effort === level}
                className={`effort-option ${effort === level ? "active" : ""}`}
                onClick={() => setEffort(level)}
              >
                <span className="effort-option-num">Уровень {level}</span>
                <span className="effort-option-label">{EFFORT_LABELS[level]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <div className="time-grid">
            <div>
              <label htmlFor="active-minutes" className="field-label">
                Активная работа (мин)
              </label>
              <input
                id="active-minutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                className="input"
                placeholder="Не указано"
                value={activeMinutesRaw}
                onChange={(e) => {
                  setActiveMinutesRaw(e.target.value);
                  setTimeError(null);
                }}
              />
            </div>

            <div>
              <label htmlFor="total-minutes" className="field-label">
                Всего времени (мин)
              </label>
              <input
                id="total-minutes"
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                className="input"
                placeholder="Не указано"
                value={totalMinutesRaw}
                onChange={(e) => {
                  setTotalMinutesRaw(e.target.value);
                  setTimeError(null);
                }}
              />
            </div>
          </div>
          {timeError ? (
            <p className="field-error" role="alert">
              {timeError}
            </p>
          ) : (
            <p className="field-help">
              Оставьте пустым, если время неизвестно. Общее время не может быть меньше активного.
            </p>
          )}
        </div>

        <div className="field-group">
          <span className="field-label">Категории</span>
          <div className="chip-picker">
            {categoryOptions.map((cat) => {
              const active = categories.some(
                (c) => normalizeText(c) === normalizeText(cat),
              );
              return (
                <button
                  key={cat}
                  type="button"
                  className={`chip-toggle ${active ? "active" : ""}`}
                  aria-pressed={active}
                  onClick={() => toggleItem(categories, cat, setCategories)}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <div className="inline-add-row">
            <input
              type="text"
              className="input"
              placeholder="Своя категория"
              aria-label="Своя категория"
              value={customCategoryInput}
              onChange={(e) => setCustomCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomCategory();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={addCustomCategory}
            >
              Добавить
            </button>
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">Техника</span>
          <div className="chip-picker">
            {equipmentOptions.map((item) => {
              const active = equipment.some(
                (e) => normalizeText(e) === normalizeText(item),
              );
              return (
                <button
                  key={item}
                  type="button"
                  className={`chip-toggle ${active ? "active" : ""}`}
                  aria-pressed={active}
                  onClick={() => toggleItem(equipment, item, setEquipment)}
                >
                  {item}
                </button>
              );
            })}
          </div>
          <div className="inline-add-row">
            <input
              type="text"
              className="input"
              placeholder="Другой прибор"
              aria-label="Другой прибор"
              value={customEquipmentInput}
              onChange={(e) => setCustomEquipmentInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomEquipment();
                }
              }}
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={addCustomEquipment}
            >
              Добавить
            </button>
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="recipe-steps" className="field-label">
            Короткий способ приготовления
          </label>
          <textarea
            id="recipe-steps"
            className="textarea"
            placeholder="Каждая строка — отдельный шаг. Для простого блюда хватит одной строки."
            value={stepsText}
            onChange={(e) => setStepsText(e.target.value)}
          />
        </div>

        <div className="form-footer">
          <button type="button" className="btn" onClick={onCancel}>
            Отмена
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || photoProcessing}
          >
            {saving ? "Сохраняем..." : "Сохранить"}
          </button>
        </div>
      </form>
    </main>
  );
}
