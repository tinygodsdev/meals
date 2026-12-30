import { useState } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";
import type { MealLog, Recipe, StatsPeriod, StoredPhoto } from "../types";
import { formatRussianDateHeading, formatTimeHHMM } from "../lib/dates";
import { computePeriodStats } from "../lib/selection";
import { pluralRu } from "../lib/text";
import { ConfirmDialog } from "./ConfirmDialog";
import { DishPhoto } from "./DishPhoto";

interface StatsViewProps {
  logs: MealLog[];
  recipes: Recipe[];
  photos: Map<string, StoredPhoto>;
  period: StatsPeriod;
  todayLocalDate: string;
  onBack: () => void;
  onChangePeriod: (period: StatsPeriod) => void;
  onOpenRecipe: (recipeId: string) => void;
  onDeleteLog: (logId: string) => Promise<void>;
}

const PERIOD_OPTIONS: Array<{ id: StatsPeriod; label: string }> = [
  { id: "7d", label: "7 дней" },
  { id: "30d", label: "30 дней" },
  { id: "all", label: "Всё время" },
];

export function StatsView({
  logs,
  recipes,
  photos,
  period,
  todayLocalDate,
  onBack,
  onChangePeriod,
  onOpenRecipe,
  onDeleteLog,
}: StatsViewProps) {
  const [logToDelete, setLogToDelete] = useState<{
    id: string;
    title: string;
    dateLabel: string;
  } | null>(null);

  const stats = computePeriodStats(logs, recipes, period, todayLocalDate);
  const recipeById = new Map(recipes.map((r) => [r.id, r]));
  const maxDishCount = stats.byDish[0]?.count ?? 1;

  return (
    <main className="container stats-wrap">
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        <span>К меню</span>
      </button>

      <h1 className="page-title">История</h1>

      <div className="period-tabs" role="tablist" aria-label="Период статистики">
        {PERIOD_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={period === opt.id}
            className={`period-tab ${period === opt.id ? "active" : ""}`}
            onClick={() => onChangePeriod(opt.id)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <section className="totals-card" aria-label="Сводка за период">
        <div>
          <strong className="totals-num">{stats.totalMarks}</strong>
          <span className="totals-label">
            {pluralRu(stats.totalMarks, "Отметка", "Отметки", "Отметок")}
          </span>
        </div>
        <div>
          <strong className="totals-num">{stats.uniqueDishes}</strong>
          <span className="totals-label">
            {pluralRu(
              stats.uniqueDishes,
              "Разное блюдо",
              "Разных блюда",
              "Разных блюд",
            )}
          </span>
        </div>
      </section>

      {stats.totalMarks === 0 ? (
        <section className="empty-state">
          <h2 className="empty-state-title">За этот период отметок нет</h2>
          <p className="empty-state-text">
            Когда нажмёте «Съел» у любого блюда, здесь появятся статистика и
            история по дням.
          </p>
        </section>
      ) : (
        <div className="stat-grid">
          <section aria-labelledby="by-dish-heading">
            <h2 id="by-dish-heading" className="stat-section-title">
              По частоте
            </h2>
            <ul className="rank-list">
              {stats.byDish.map((row) => (
                <li key={row.recipeId}>
                  <div className="rank-head">
                    <div>
                      <button
                        type="button"
                        className="rank-link"
                        onClick={() => onOpenRecipe(row.recipeId)}
                      >
                        {row.title}
                      </button>
                      {row.archived && (
                        <span
                          className="archived-pill"
                          style={{ marginLeft: 8 }}
                        >
                          в архиве
                        </span>
                      )}
                    </div>
                    <span className="rank-count">{row.count}</span>
                  </div>
                  <div className="rank-track" aria-hidden="true">
                    <span
                      className="rank-bar"
                      style={{ width: `${(row.count / maxDishCount) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="by-day-heading">
            <h2 id="by-day-heading" className="stat-section-title">
              По дням
            </h2>
            {stats.byDay.map((group) => {
              const heading = formatRussianDateHeading(
                group.localDate,
                todayLocalDate,
              );
              return (
                <div key={group.localDate} className="day-group">
                  <h3 className="day-heading">{heading}</h3>
                  <ul className="entry-list">
                    {group.entries.map(({ log, recipeTitle, recipeArchived }) => {
                      const rec = recipeById.get(log.recipeId);
                      return (
                        <li key={log.id} className="entry-row">
                          <div className="entry-thumb">
                            <DishPhoto
                              recipe={
                                rec ?? {
                                  id: log.recipeId,
                                  title: recipeTitle,
                                  photoKind: "none",
                                  bundledPhoto: null,
                                }
                              }
                              customPhoto={photos.get(log.recipeId)}
                            />
                          </div>
                          <div className="entry-info">
                            <span className="entry-title">
                              {recipeTitle}
                              {recipeArchived ? " (в архиве)" : ""}
                            </span>
                            <span className="entry-time">
                              {formatTimeHHMM(log.eatenAt)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="entry-delete-btn"
                            aria-label={`Удалить запись «${recipeTitle}»`}
                            onClick={() =>
                              setLogToDelete({
                                id: log.id,
                                title: recipeTitle,
                                dateLabel: `${heading}, ${formatTimeHHMM(log.eatenAt)}`,
                              })
                            }
                          >
                            <Trash2 size={17} />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        </div>
      )}

      {logToDelete && (
        <ConfirmDialog
          title="Удалить отметку?"
          message={`Запись «${logToDelete.title}» (${logToDelete.dateLabel}) будет удалена из истории.`}
          confirmLabel="Удалить"
          danger
          onCancel={() => setLogToDelete(null)}
          onConfirm={async () => {
            const id = logToDelete.id;
            setLogToDelete(null);
            await onDeleteLog(id);
          }}
        />
      )}
    </main>
  );
}
