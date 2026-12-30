import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Plus, Settings } from "lucide-react";
import type {
  BackupFileV1,
  GalleryFilters,
  MealLog,
  Recipe,
  StatsPeriod,
  StoredPhoto,
} from "./types";
import { STARTER_RECIPES } from "./data/starterRecipes";
import { getLocalDateString } from "./lib/dates";
import {
  addMealLog,
  deleteMealLog,
  generateId,
  initializeAndLoad,
  putRecipe,
  resetDatabaseToSeed,
  restoreFromBackup,
  saveRecipeWithPhoto,
} from "./lib/db";
import {
  buildHistoryMap,
  collectAllCategories,
  collectAllIngredientSuggestions,
  filterRecipes,
  orderGalleryRecipes,
  pickNextThree,
} from "./lib/selection";
import { GalleryView, type SuggestSession } from "./components/GalleryView";
import { BrandMoonLogo, BuffetIcon } from "./components/Icons";
import { RecipeDetailView } from "./components/RecipeDetailView";
import {
  RecipeFormView,
  type PhotoSaveAction,
} from "./components/RecipeFormView";
import { SettingsView } from "./components/SettingsView";
import { StatsView } from "./components/StatsView";
import { UndoToast } from "./components/Toast";

type AppView =
  | { type: "gallery" }
  | { type: "recipe"; recipeId: string; returnTo: "gallery" | "stats" | "settings" }
  | { type: "create" }
  | { type: "edit"; recipeId: string }
  | { type: "stats" }
  | { type: "settings" };

const INITIAL_FILTERS: GalleryFilters = {
  query: "",
  maxEffort: null,
  category: null,
  mode: "all",
};

const EMPTY_SUGGEST: SuggestSession = {
  open: false,
  batch: [],
  shownIds: [],
  exhausted: false,
  remainingCount: 0,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [logs, setLogs] = useState<MealLog[]>([]);
  const [photos, setPhotos] = useState<Map<string, StoredPhoto>>(new Map());
  const [dailySeed, setDailySeed] = useState<number>(1);
  const [todayLocalDate, setTodayLocalDate] = useState<string>(() =>
    getLocalDateString(),
  );

  const [view, setView] = useState<AppView>({ type: "gallery" });
  const [filters, setFilters] = useState<GalleryFilters>(INITIAL_FILTERS);
  const [statsPeriod, setStatsPeriod] = useState<StatsPeriod>("30d");

  const [pinnedOrderIds, setPinnedOrderIds] = useState<string[] | null>(null);
  const [suggest, setSuggest] = useState<SuggestSession>(EMPTY_SUGGEST);

  const [cooldownIds, setCooldownIds] = useState<Set<string>>(new Set());
  const [undoToast, setUndoToast] = useState<{
    logId: string;
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const galleryScrollRef = useRef<number>(0);
  const shouldRestoreScrollRef = useRef<boolean>(false);

  const loadAll = useCallback(async (dateStr: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await initializeAndLoad(dateStr);
      setRecipes(data.recipes);
      setLogs(data.logs);
      setPhotos(data.photos);
      setDailySeed(data.dailySeed);
      setPinnedOrderIds(null);
    } catch (err) {
      // Fallback to starter recipes in read-only/restricted browsers (e.g. screenshot bots)
      if (typeof indexedDB === "undefined") {
        setRecipes(STARTER_RECIPES);
        setLogs([]);
        setPhotos(new Map());
        setDailySeed(1);
        setPinnedOrderIds(null);
      } else {
        setLoadError(
          err instanceof Error
            ? err.message
            : "Не удалось загрузить локальную базу данных.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(todayLocalDate);
  }, [loadAll, todayLocalDate]);

  useEffect(() => {
    const checkDate = () => {
      const current = getLocalDateString();
      setTodayLocalDate((prev) => (prev === current ? prev : current));
    };
    const interval = window.setInterval(checkDate, 60_000);
    document.addEventListener("visibilitychange", checkDate);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDate);
    };
  }, []);

  const historyMap = useMemo(() => buildHistoryMap(logs), [logs]);
  const categories = useMemo(() => collectAllCategories(recipes), [recipes]);
  const ingredientSuggestions = useMemo(
    () => collectAllIngredientSuggestions(recipes),
    [recipes],
  );

  const activeRecipesCount = useMemo(
    () => recipes.filter((r) => !r.archived).length,
    [recipes],
  );
  const archivedRecipes = useMemo(
    () =>
      recipes
        .filter((r) => r.archived)
        .sort((a, b) => a.title.localeCompare(b.title, "ru")),
    [recipes],
  );

  const filteredRecipes = useMemo(
    () => filterRecipes(recipes, filters, historyMap),
    [recipes, filters, historyMap],
  );

  const computedOrderedRecipes = useMemo(
    () =>
      orderGalleryRecipes(filteredRecipes, historyMap, filters.mode, dailySeed),
    [filteredRecipes, historyMap, filters.mode, dailySeed],
  );

  const recipeMap = useMemo(() => {
    const map = new Map<string, Recipe>();
    for (const r of recipes) map.set(r.id, r);
    return map;
  }, [recipes]);

  const displayedGalleryRecipes = useMemo(() => {
    if (!pinnedOrderIds) {
      return computedOrderedRecipes;
    }
    const ordered: Recipe[] = [];
    const seen = new Set<string>();
    for (const id of pinnedOrderIds) {
      const rec = recipeMap.get(id);
      if (rec && !rec.archived) {
        ordered.push(rec);
        seen.add(id);
      }
    }
    for (const rec of computedOrderedRecipes) {
      if (!seen.has(rec.id)) {
        ordered.push(rec);
      }
    }
    return ordered;
  }, [pinnedOrderIds, computedOrderedRecipes, recipeMap]);

  useLayoutEffect(() => {
    if (view.type === "gallery" && shouldRestoreScrollRef.current) {
      const targetY = galleryScrollRef.current;
      shouldRestoreScrollRef.current = false;
      window.scrollTo(0, targetY);
      window.requestAnimationFrame(() => window.scrollTo(0, targetY));
    }
  }, [view]);

  const resetPinnedOrderAndSuggest = useCallback(() => {
    setPinnedOrderIds(null);
    setSuggest(EMPTY_SUGGEST);
  }, []);

  const handleChangeFilters = useCallback((patch: Partial<GalleryFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPinnedOrderIds(null);
    setSuggest(EMPTY_SUGGEST);
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
    setPinnedOrderIds(null);
    setSuggest(EMPTY_SUGGEST);
  }, []);

  const openGalleryFresh = useCallback(() => {
    setPinnedOrderIds(null);
    setSuggest(EMPTY_SUGGEST);
    setView({ type: "gallery" });
    window.scrollTo(0, 0);
  }, []);

  const openRecipeFrom = useCallback(
    (recipeId: string, source: "gallery" | "stats" | "settings") => {
      if (source === "gallery") {
        galleryScrollRef.current = window.scrollY;
        setPinnedOrderIds(displayedGalleryRecipes.map((r) => r.id));
      }
      setView({ type: "recipe", recipeId, returnTo: source });
      window.scrollTo(0, 0);
    },
    [displayedGalleryRecipes],
  );

  const handleBackFromRecipe = useCallback(() => {
    if (view.type !== "recipe") return;
    if (view.returnTo === "gallery") {
      shouldRestoreScrollRef.current = true;
      setView({ type: "gallery" });
    } else if (view.returnTo === "stats") {
      setView({ type: "stats" });
    } else {
      setView({ type: "settings" });
    }
  }, [view]);

  const showUndoToast = useCallback((logId: string, message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setUndoToast({ logId, message });
    toastTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const handleEatRecipe = useCallback(
    async (recipe: Recipe) => {
      if (cooldownIds.has(recipe.id)) return;

      if (view.type === "gallery" && pinnedOrderIds === null) {
        setPinnedOrderIds(computedOrderedRecipes.map((r) => r.id));
      }

      setCooldownIds((prev) => new Set(prev).add(recipe.id));
      window.setTimeout(() => {
        setCooldownIds((prev) => {
          const next = new Set(prev);
          next.delete(recipe.id);
          return next;
        });
      }, 900);

      const now = new Date();
      const newLog: MealLog = {
        id: generateId(),
        recipeId: recipe.id,
        eatenAt: now.toISOString(),
        localDate: getLocalDateString(now),
      };

      await addMealLog(newLog);
      setLogs((prev) => [...prev, newLog]);
      showUndoToast(newLog.id, `Отмечено: ${recipe.title}`);
    },
    [
      cooldownIds,
      view.type,
      pinnedOrderIds,
      computedOrderedRecipes,
      showUndoToast,
    ],
  );

  const handleUndoToast = useCallback(async () => {
    if (!undoToast) return;
    const { logId } = undoToast;
    setUndoToast(null);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    await deleteMealLog(logId);
    setLogs((prev) => prev.filter((l) => l.id !== logId));
  }, [undoToast]);

  const handleDeleteLog = useCallback(async (logId: string) => {
    await deleteMealLog(logId);
    setLogs((prev) => prev.filter((l) => l.id !== logId));
  }, []);

  // Suggest Three actions (used by both bottom nav button & inline banner)
  const handleTriggerSuggest = useCallback(() => {
    if (view.type !== "gallery") {
      setView({ type: "gallery" });
    }
    if (!suggest.open) {
      const result = pickNextThree(displayedGalleryRecipes, []);
      setSuggest({
        open: true,
        batch: result.picked,
        shownIds: result.nextShownIds,
        exhausted: result.exhausted,
        remainingCount: result.remainingCount,
      });
    } else if (suggest.exhausted || suggest.remainingCount === 0) {
      const result = pickNextThree(displayedGalleryRecipes, []);
      setSuggest({
        open: true,
        batch: result.picked,
        shownIds: result.nextShownIds,
        exhausted: result.exhausted,
        remainingCount: result.remainingCount,
      });
    } else {
      const result = pickNextThree(displayedGalleryRecipes, suggest.shownIds);
      setSuggest({
        open: true,
        batch: result.picked,
        shownIds: result.nextShownIds,
        exhausted: result.exhausted,
        remainingCount: result.remainingCount,
      });
    }
    window.scrollTo(0, 0);
  }, [view.type, suggest, displayedGalleryRecipes]);

  const handleNextSuggest = useCallback(() => {
    const result = pickNextThree(displayedGalleryRecipes, suggest.shownIds);
    setSuggest({
      open: true,
      batch: result.picked,
      shownIds: result.nextShownIds,
      exhausted: result.exhausted,
      remainingCount: result.remainingCount,
    });
    window.scrollTo(0, 0);
  }, [displayedGalleryRecipes, suggest.shownIds]);

  const handleRestartSuggest = useCallback(() => {
    const result = pickNextThree(displayedGalleryRecipes, []);
    setSuggest({
      open: true,
      batch: result.picked,
      shownIds: result.nextShownIds,
      exhausted: result.exhausted,
      remainingCount: result.remainingCount,
    });
    window.scrollTo(0, 0);
  }, [displayedGalleryRecipes]);

  const handleSaveRecipe = useCallback(
    async (draft: Recipe, photoAction: PhotoSaveAction) => {
      const isCreate = !draft.id;
      const finalRecipe: Recipe = {
        ...draft,
        id: isCreate ? generateId() : draft.id,
      };

      const savedPhoto = await saveRecipeWithPhoto(finalRecipe, photoAction);

      setRecipes((prev) => {
        if (isCreate) return [finalRecipe, ...prev];
        return prev.map((r) => (r.id === finalRecipe.id ? finalRecipe : r));
      });

      setPhotos((prev) => {
        const next = new Map(prev);
        if (photoAction.type === "set" && savedPhoto) {
          next.set(finalRecipe.id, savedPhoto);
        } else if (photoAction.type === "remove") {
          next.delete(finalRecipe.id);
        }
        return next;
      });

      resetPinnedOrderAndSuggest();
      setView({
        type: "recipe",
        recipeId: finalRecipe.id,
        returnTo: "gallery",
      });
      window.scrollTo(0, 0);
    },
    [resetPinnedOrderAndSuggest],
  );

  const handleDuplicateRecipe = useCallback(
    async (source: Recipe) => {
      const now = new Date().toISOString();
      const newId = generateId();
      const duplicate: Recipe = {
        ...source,
        id: newId,
        title: `${source.title} (копия)`,
        archived: false,
        isStarter: false,
        createdAt: now,
        updatedAt: now,
      };

      const sourcePhoto = photos.get(source.id);
      const photoAction: PhotoSaveAction =
        source.photoKind === "custom" && sourcePhoto
          ? {
              type: "set",
              bytes: sourcePhoto.bytes,
              mimeType: sourcePhoto.mimeType,
            }
          : { type: "keep" };

      const savedPhoto = await saveRecipeWithPhoto(duplicate, photoAction);
      setRecipes((prev) => [duplicate, ...prev]);
      if (savedPhoto) {
        setPhotos((prev) => {
          const next = new Map(prev);
          next.set(newId, savedPhoto);
          return next;
        });
      }
      resetPinnedOrderAndSuggest();
      setView({ type: "recipe", recipeId: newId, returnTo: "gallery" });
      window.scrollTo(0, 0);
    },
    [photos, resetPinnedOrderAndSuggest],
  );

  const handleToggleArchive = useCallback(
    async (target: Recipe) => {
      const updated: Recipe = {
        ...target,
        archived: !target.archived,
        updatedAt: new Date().toISOString(),
      };
      await putRecipe(updated);
      setRecipes((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r)),
      );
      resetPinnedOrderAndSuggest();
      if (updated.archived) {
        setView({ type: "gallery" });
      }
    },
    [resetPinnedOrderAndSuggest],
  );

  const handleRestoreArchived = useCallback(
    async (target: Recipe) => {
      const updated: Recipe = {
        ...target,
        archived: false,
        updatedAt: new Date().toISOString(),
      };
      await putRecipe(updated);
      setRecipes((prev) =>
        prev.map((r) => (r.id === updated.id ? updated : r)),
      );
      resetPinnedOrderAndSuggest();
    },
    [resetPinnedOrderAndSuggest],
  );

  const handleRestoreBackup = useCallback(
    async (backup: BackupFileV1) => {
      await restoreFromBackup(backup);
      await loadAll(getLocalDateString());
      setFilters(INITIAL_FILTERS);
      setSuggest(EMPTY_SUGGEST);
    },
    [loadAll],
  );

  const handleResetToSeed = useCallback(async () => {
    const today = getLocalDateString();
    await resetDatabaseToSeed(today);
    await loadAll(today);
    setFilters(INITIAL_FILTERS);
    setSuggest(EMPTY_SUGGEST);
  }, [loadAll]);

  const currentRecipe =
    view.type === "recipe" || view.type === "edit"
      ? recipeMap.get(view.recipeId)
      : undefined;

  const showBottomNav = view.type === "gallery";
  const suggestButtonLabel = !suggest.open
    ? "Предложи три"
    : suggest.exhausted || suggest.remainingCount === 0
      ? "Заново"
      : "Ещё три";

  return (
    <div className={`app-shell ${showBottomNav ? "" : "no-bottom-nav"}`}>
      <div className="checkered-stripe" aria-hidden="true" />

      <header className="container site-header">
        <button
          type="button"
          className="brand-btn"
          onClick={openGalleryFresh}
        >
          <BrandMoonLogo />
          <span className="brand-title">Домашнее меню</span>
        </button>

        <div className="header-tools">
          {showBottomNav && (
            <nav className="bottom-nav" aria-label="Основная навигация">
              <button
                type="button"
                className={`nav-item-btn ${view.type === "gallery" ? "active" : ""}`}
                onClick={openGalleryFresh}
              >
                <BuffetIcon name="cloche" size={20} />
                <span>Меню</span>
              </button>

              <button
                type="button"
                className="suggest-hero-btn"
                disabled={displayedGalleryRecipes.length === 0}
                onClick={handleTriggerSuggest}
              >
                <BuffetIcon name="dice" className="dice-ico" size={19} />
                <span>{suggestButtonLabel}</span>
              </button>

              <button
                type="button"
                className="nav-item-btn"
                aria-label="История и статистика"
                onClick={() => {
                  setView({ type: "stats" });
                  window.scrollTo(0, 0);
                }}
              >
                <BuffetIcon name="history" size={20} />
                <span>История</span>
              </button>
            </nav>
          )}

          <button
            type="button"
            className={`header-icon-btn ${view.type === "settings" ? "active" : ""}`}
            aria-label="Настройки и резервная копия"
            aria-current={view.type === "settings" ? "page" : undefined}
            onClick={() => {
              setView({ type: "settings" });
              window.scrollTo(0, 0);
            }}
          >
            <Settings size={19} aria-hidden="true" />
            <span className="desktop-label">Настройки</span>
          </button>

          <button
            type="button"
            className="header-icon-btn add-btn"
            aria-label="Добавить новое блюдо"
            onClick={() => {
              setView({ type: "create" });
              window.scrollTo(0, 0);
            }}
          >
            <Plus size={19} aria-hidden="true" />
            <span className="desktop-label">Добавить</span>
          </button>
        </div>
      </header>

      {loading ? (
        <div className="loading-screen" role="status">
          Загружаем меню...
        </div>
      ) : loadError ? (
        <main className="container">
          <div className="empty-state">
            <h1 className="empty-state-title">Не удалось открыть данные</h1>
            <p className="empty-state-text">{loadError}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void loadAll(todayLocalDate)}
            >
              Повторить
            </button>
          </div>
        </main>
      ) : view.type === "gallery" ? (
        <GalleryView
          recipes={displayedGalleryRecipes}
          allActiveCount={activeRecipesCount}
          hasAnyHistory={logs.length > 0}
          categories={categories}
          filters={filters}
          historyMap={historyMap}
          photos={photos}
          todayLocalDate={todayLocalDate}
          cooldownIds={cooldownIds}
          suggest={suggest}
          onChangeFilters={handleChangeFilters}
          onResetFilters={handleResetFilters}
          onOpenRecipe={(id) => openRecipeFrom(id, "gallery")}
          onEatRecipe={handleEatRecipe}
          onNextSuggest={handleNextSuggest}
          onRestartSuggest={handleRestartSuggest}
          onCloseSuggest={() =>
            setSuggest((prev) => ({ ...prev, open: false }))
          }
        />
      ) : view.type === "recipe" && currentRecipe ? (
        <RecipeDetailView
          recipe={currentRecipe}
          allRecipes={recipes}
          summary={historyMap.get(currentRecipe.id)}
          photos={photos}
          todayLocalDate={todayLocalDate}
          isCooldown={cooldownIds.has(currentRecipe.id)}
          onBack={handleBackFromRecipe}
          onEat={handleEatRecipe}
          onEdit={(id) => setView({ type: "edit", recipeId: id })}
          onDuplicate={handleDuplicateRecipe}
          onToggleArchive={handleToggleArchive}
          onOpenRecipe={(id) =>
            setView({ type: "recipe", recipeId: id, returnTo: view.returnTo })
          }
        />
      ) : view.type === "create" ? (
        <RecipeFormView
          ingredientSuggestions={ingredientSuggestions}
          availableCategories={categories}
          onCancel={() => setView({ type: "gallery" })}
          onSave={handleSaveRecipe}
        />
      ) : view.type === "edit" && currentRecipe ? (
        <RecipeFormView
          existingRecipe={currentRecipe}
          existingPhoto={photos.get(currentRecipe.id)}
          ingredientSuggestions={ingredientSuggestions}
          availableCategories={categories}
          onCancel={() =>
            setView({
              type: "recipe",
              recipeId: currentRecipe.id,
              returnTo: "gallery",
            })
          }
          onSave={handleSaveRecipe}
        />
      ) : view.type === "stats" ? (
        <StatsView
          logs={logs}
          recipes={recipes}
          photos={photos}
          period={statsPeriod}
          todayLocalDate={todayLocalDate}
          onBack={openGalleryFresh}
          onChangePeriod={setStatsPeriod}
          onOpenRecipe={(id) => openRecipeFrom(id, "stats")}
          onDeleteLog={handleDeleteLog}
        />
      ) : view.type === "settings" ? (
        <SettingsView
          archivedRecipes={archivedRecipes}
          onBack={openGalleryFresh}
          onRestoreArchived={handleRestoreArchived}
          onRestoreBackup={handleRestoreBackup}
          onResetToSeed={handleResetToSeed}
          onOpenRecipe={(id) => openRecipeFrom(id, "settings")}
        />
      ) : (
        <main className="container">
          <div className="empty-state">
            <h1 className="empty-state-title">Блюдо не найдено</h1>
            <button
              type="button"
              className="btn btn-primary"
              onClick={openGalleryFresh}
            >
              Вернуться в меню
            </button>
          </div>
        </main>
      )}

      {undoToast && (
        <UndoToast
          message={undoToast.message}
          onUndo={handleUndoToast}
          onDismiss={() => setUndoToast(null)}
        />
      )}
    </div>
  );
}
