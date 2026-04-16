import { randomUUID } from 'crypto';
import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@delightify/shared';
import type {
  ExportKubejsResult,
  IpcResponse,
  RecipeEdit,
  RecipeEditSaveRequest,
} from '@delightify/shared';
import { createProjectDbClient } from '../services/database';
import { appPaths } from '../services/paths';
import { exportKubejs } from '../services/export/kubejs';
import { inferRecipeTypeId } from '../services/recipes/utils';

function mapRecipeEditRow(row: any): RecipeEdit {
  return {
    editId: row.edit_id,
    recipeId: row.recipe_id,
    editType: row.edit_type,
    originalRecipe: row.original_recipe || undefined,
    editedRecipe: row.edited_recipe,
    description: row.description || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isExported: Boolean(row.is_exported),
    exportedAt: row.exported_at || undefined,
    typeId: inferRecipeTypeId(row.edited_recipe) || inferRecipeTypeId(row.original_recipe),
  };
}

export function registerRecipeEditHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.RECIPE_EDIT_LIST, async (
    _event,
    projectPath: string
  ): Promise<IpcResponse<RecipeEdit[]>> => {
    try {
      const db = createProjectDbClient(appPaths.projectDb(projectPath));
      const result = await db.execute(`
        SELECT *
        FROM recipe_edits
        ORDER BY updated_at DESC
      `);

      return {
        success: true,
        data: result.rows.map((row: any) => mapRecipeEditRow(row)),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '获取配方编辑失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_EDIT_GET, async (
    _event,
    projectPath: string,
    editId: string
  ): Promise<IpcResponse<RecipeEdit | null>> => {
    try {
      const db = createProjectDbClient(appPaths.projectDb(projectPath));
      const result = await db.execute({
        sql: 'SELECT * FROM recipe_edits WHERE edit_id = ? LIMIT 1',
        args: [editId],
      });
      const row = result.rows[0] as any;
      return { success: true, data: row ? mapRecipeEditRow(row) : null };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '获取配方编辑失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_EDIT_SAVE, async (
    _event,
    projectPath: string,
    request: RecipeEditSaveRequest
  ): Promise<IpcResponse<RecipeEdit>> => {
    try {
      const db = createProjectDbClient(appPaths.projectDb(projectPath));
      const now = new Date().toISOString();
      const existingId = request.editId?.trim();
      const editId = existingId || randomUUID();

      const existing = existingId
        ? await db.execute({
            sql: 'SELECT created_at FROM recipe_edits WHERE edit_id = ? LIMIT 1',
            args: [editId],
          })
        : { rows: [] };

      const createdAt = (existing.rows[0] as any)?.created_at || now;

      if (existing.rows.length > 0) {
        await db.execute({
          sql: `
            UPDATE recipe_edits
            SET recipe_id = ?, edit_type = ?, original_recipe = ?, edited_recipe = ?, description = ?, updated_at = ?, is_exported = 0, exported_at = NULL
            WHERE edit_id = ?
          `,
          args: [
            request.recipeId,
            request.editType,
            request.originalRecipe || null,
            request.editedRecipe,
            request.description || null,
            now,
            editId,
          ],
        });
      } else {
        await db.execute({
          sql: `
            INSERT INTO recipe_edits
            (edit_id, recipe_id, edit_type, original_recipe, edited_recipe, description, created_at, updated_at, is_exported, exported_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          args: [
            editId,
            request.recipeId,
            request.editType,
            request.originalRecipe || null,
            request.editedRecipe,
            request.description || null,
            createdAt,
            now,
            0,
            null,
          ],
        });
      }

      const result = await db.execute({
        sql: 'SELECT * FROM recipe_edits WHERE edit_id = ? LIMIT 1',
        args: [editId],
      });

      return {
        success: true,
        data: mapRecipeEditRow(result.rows[0] as any),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '保存配方编辑失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.EXPORT_KUBEJS, async (
    _event,
    projectPath: string
  ): Promise<IpcResponse<ExportKubejsResult>> => {
    try {
      const result = await exportKubejs(projectPath);
      return { success: true, data: result };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '导出 KubeJS 失败';
      return { success: false, error: errorMessage };
    }
  });
}
