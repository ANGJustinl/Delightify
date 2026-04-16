/**
 * Recipe Types IPC Handlers
 * 
 * 配方类型元数据相关的 IPC 接口
 */

import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@delightify/shared';
import type { IpcResponse, RecipeTypeMetadata, RecipeTypeStats } from '@delightify/shared';
import {
  loadAllRecipeTypes,
  getRecipeType,
  getRecipeTypesByMod,
  clearRecipeTypeCache,
  getRecipeTypeStats,
} from '../services/recipe-types/loader';

export function registerRecipeTypesHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.RECIPE_TYPES_GET_ALL, async (): Promise<IpcResponse<RecipeTypeMetadata[]>> => {
    try {
      const types = await loadAllRecipeTypes();
      return { success: true, data: types };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '加载失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_TYPES_GET, async (
    _event,
    recipeTypeId: string
  ): Promise<IpcResponse<RecipeTypeMetadata | null>> => {
    try {
      const type = await getRecipeType(recipeTypeId);
      return { success: true, data: type };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '获取失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_TYPES_GET_BY_MOD, async (
    _event,
    modId: string
  ): Promise<IpcResponse<RecipeTypeMetadata[]>> => {
    try {
      const types = await getRecipeTypesByMod(modId);
      return { success: true, data: types };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '获取失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_TYPES_CLEAR_CACHE, async (): Promise<IpcResponse<void>> => {
    try {
      clearRecipeTypeCache();
      return { success: true, data: undefined };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '清除失败';
      return { success: false, error: errorMessage };
    }
  });

  ipcMain.handle(IPC_CHANNELS.RECIPE_TYPES_GET_STATS, async (): Promise<IpcResponse<RecipeTypeStats>> => {
    try {
      const stats = await getRecipeTypeStats();
      return { success: true, data: stats };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : '获取失败';
      return { success: false, error: errorMessage };
    }
  });
}
