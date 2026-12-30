import { useRef, useState } from "react";
import { ArchiveRestore, ArrowLeft, Download, Upload } from "lucide-react";
import type { BackupFileV1, Recipe } from "../types";
import {
  exportBackup,
  validateBackupJson,
  type BackupValidationResult,
} from "../lib/db";
import { getLocalDateString } from "../lib/dates";
import { formatDishesCount, formatMarksCount } from "../lib/text";
import { ConfirmDialog } from "./ConfirmDialog";

interface SettingsViewProps {
  archivedRecipes: Recipe[];
  onBack: () => void;
  onRestoreArchived: (recipe: Recipe) => Promise<void>;
  onRestoreBackup: (backup: BackupFileV1) => Promise<void>;
  onOpenRecipe: (recipeId: string) => void;
}

export function SettingsView({
  archivedRecipes,
  onBack,
  onRestoreArchived,
  onRestoreBackup,
  onOpenRecipe,
}: SettingsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusSuccess, setStatusSuccess] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] =
    useState<BackupValidationResult | null>(null);

  const handleExport = async () => {
    setStatusError(null);
    setStatusSuccess(null);
    setExporting(true);
    try {
      const backup = await exportBackup();
      const json = JSON.stringify(backup, null, 2);
      const blob = new Blob([json], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `domashnee-menyu-backup-${getLocalDateString()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusSuccess("Резервная копия сохранена на устройство.");
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? `Ошибка экспорта: ${err.message}`
          : "Не удалось создать резервную копию.",
      );
    } finally {
      setExporting(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusError(null);
    setStatusSuccess(null);

    try {
      const text = await file.text();
      const result = validateBackupJson(text);
      if (!result.valid) {
        setStatusError(result.error);
      } else {
        setPendingRestore(result);
      }
    } catch {
      setStatusError("Не удалось прочитать выбранный файл.");
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    const backup = pendingRestore.data;
    setPendingRestore(null);
    setRestoring(true);
    setStatusError(null);
    try {
      await onRestoreBackup(backup);
      setStatusSuccess("Данные успешно восстановлены из резервной копии.");
    } catch (err) {
      setStatusError(
        err instanceof Error
          ? `Не удалось восстановить данные: ${err.message}. Прежнее состояние сохранено.`
          : "Не удалось восстановить данные. Прежнее состояние сохранено.",
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <main className="container settings-wrap">
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
        <ArrowLeft size={18} aria-hidden="true" />
        <span>К меню</span>
      </button>

      <h1 className="page-title">Настройки и данные</h1>

      <section className="buffet-card" aria-labelledby="storage-heading">
        <h2 id="storage-heading" className="buffet-card-title">
          Локальное хранение и резервная копия
        </h2>
        <p className="settings-note">
          Все рецепты, ваши фотографии, архив и история отметок хранятся только
          локально в этом браузере на этом устройстве. Сервера и облачной
          синхронизации нет. Чтобы перенести данные на другое устройство или не
          потерять их при очистке браузера, сохраняйте резервную копию одним
          файлом.
        </p>

        <div className="settings-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting}
            onClick={handleExport}
          >
            <Download size={17} aria-hidden="true" />
            <span>{exporting ? "Готовим файл..." : "Экспортировать копию"}</span>
          </button>

          <input
            ref={fileInputRef}
            id="backup-restore-input"
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={handleFileSelected}
          />
          <label
            htmlFor="backup-restore-input"
            className="btn"
            aria-disabled={restoring}
          >
            <Upload size={17} aria-hidden="true" />
            <span>
              {restoring ? "Восстанавливаем..." : "Восстановить из файла"}
            </span>
          </label>
        </div>

        {statusError && (
          <div
            className="error-banner"
            role="alert"
            style={{ marginTop: 14, marginBottom: 0 }}
          >
            {statusError}
          </div>
        )}

        {statusSuccess && (
          <div className="success-banner" role="status">
            {statusSuccess}
          </div>
        )}
      </section>

      <section className="buffet-card" aria-labelledby="archive-heading">
        <h2 id="archive-heading" className="buffet-card-title">
          Архив блюд ({archivedRecipes.length})
        </h2>
        {archivedRecipes.length === 0 ? (
          <p className="settings-note" style={{ marginBottom: 0 }}>
            В архиве пока пусто. Архивированные блюда скрываются из галереи, но
            их история отметок сохраняется.
          </p>
        ) : (
          <ul className="archive-list">
            {archivedRecipes.map((recipe) => (
              <li key={recipe.id} className="archive-item">
                <button
                  type="button"
                  className="rank-link"
                  onClick={() => onOpenRecipe(recipe.id)}
                >
                  {recipe.title}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onRestoreArchived(recipe)}
                >
                  <ArchiveRestore size={15} aria-hidden="true" />
                  <span>Восстановить</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pendingRestore && (
        <ConfirmDialog
          title="Заменить текущие данные?"
          message={`В файле найдено: ${formatDishesCount(pendingRestore.summary.totalRecipes)} (в архиве: ${pendingRestore.summary.archivedRecipes}), ${formatMarksCount(pendingRestore.summary.totalLogs)} и фото: ${pendingRestore.summary.totalPhotos}. Текущие данные в этом браузере будут заменены.`}
          confirmLabel="Восстановить"
          danger
          onCancel={() => setPendingRestore(null)}
          onConfirm={handleConfirmRestore}
        />
      )}
    </main>
  );
}
