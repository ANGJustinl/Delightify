import { randomUUID } from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { ExportKubejsResult, RecipeEdit } from '@delightify/shared';
import { createProjectDbClient } from '../database';
import { appPaths } from '../paths';
import { parseRecipeJson, extractSlotValue } from '../recipes/utils';

type RecipeJson = Record<string, unknown>;

function quote(value: string): string {
  return JSON.stringify(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toTimestampSlug(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

function renderObjectLiteral(entries: Record<string, string>): string {
  const parts = Object.entries(entries).map(([key, value]) => `${JSON.stringify(key)}: ${value}`);
  return `{ ${parts.join(', ')} }`;
}

function serializeItemStack(value: unknown): string | null {
  const slotValue = extractSlotValue(value);
  if (!slotValue?.item) return null;

  if (isRecord(value) && typeof value.count === 'number' && value.count > 1) {
    return `Item.of(${quote(slotValue.item)}, ${value.count})`;
  }

  return quote(slotValue.item);
}

function serializeIngredient(value: unknown): string | null {
  const slotValue = extractSlotValue(value);
  if (!slotValue) return null;
  if (slotValue.item) return quote(slotValue.item);
  if (slotValue.tag) return quote(`#${slotValue.tag}`);
  return null;
}

function serializeShapedRecipe(recipeId: string, json: RecipeJson): string | null {
  if (!Array.isArray(json.pattern) || !isRecord(json.key)) return null;
  const resultExpr = serializeItemStack(json.result);
  if (!resultExpr) return null;

  const keyEntries: Record<string, string> = {};
  for (const [char, value] of Object.entries(json.key)) {
    const serialized = serializeIngredient(value);
    if (!serialized) return null;
    keyEntries[char] = serialized;
  }

  return `  event.shaped(${resultExpr}, ${JSON.stringify(json.pattern)}, ${renderObjectLiteral(keyEntries)}).id(${quote(recipeId)});`;
}

function serializeShapelessRecipe(recipeId: string, json: RecipeJson): string | null {
  if (!Array.isArray(json.ingredients)) return null;
  const resultExpr = serializeItemStack(json.result);
  if (!resultExpr) return null;

  const ingredients = json.ingredients.map((ingredient) => serializeIngredient(ingredient));
  if (ingredients.some((ingredient) => !ingredient)) return null;

  return `  event.shapeless(${resultExpr}, [${ingredients.join(', ')}]).id(${quote(recipeId)});`;
}

function appendCookingOptions(base: string, json: RecipeJson): string {
  let statement = base;
  if (typeof json.experience === 'number') {
    statement += `.xp(${json.experience})`;
  }
  if (typeof json.cookingtime === 'number') {
    statement += `.cookingTime(${json.cookingtime})`;
  }
  return statement;
}

function serializeSingleInputRecipe(recipeId: string, json: RecipeJson, builderName: string): string | null {
  const resultExpr = serializeItemStack(json.result) || (typeof json.result === 'string' ? quote(json.result) : null);
  const ingredientExpr = serializeIngredient(json.ingredient);
  if (!resultExpr || !ingredientExpr) return null;

  const base = `  event.${builderName}(${resultExpr}, ${ingredientExpr})`;
  return `${appendCookingOptions(base, json)}.id(${quote(recipeId)});`;
}

function serializeStonecuttingRecipe(recipeId: string, json: RecipeJson): string | null {
  const resultExpr = serializeItemStack(
    isRecord(json.result) ? json.result : { item: json.result, count: json.count }
  ) || (typeof json.result === 'string' ? quote(json.result) : null);
  const ingredientExpr = serializeIngredient(json.ingredient);
  if (!resultExpr || !ingredientExpr) return null;

  return `  event.stonecutting(${resultExpr}, ${ingredientExpr}).id(${quote(recipeId)});`;
}

function serializeSmithingRecipe(recipeId: string, json: RecipeJson): string | null {
  const resultExpr = serializeItemStack(json.result);
  const baseExpr = serializeIngredient(json.base);
  const additionExpr = serializeIngredient(json.addition);
  if (!resultExpr || !baseExpr || !additionExpr) return null;

  return `  event.smithing(${resultExpr}, ${baseExpr}, ${additionExpr}).id(${quote(recipeId)});`;
}

function serializeCustomRecipe(recipeId: string, json: RecipeJson): string {
  return `  event.custom(${JSON.stringify(json)}).id(${quote(recipeId)});`;
}

function serializeRecipeBody(recipeId: string, json: RecipeJson): string {
  const typeId = typeof json.type === 'string' ? json.type : '';

  const specialized =
    (typeId === 'minecraft:crafting_shaped' && serializeShapedRecipe(recipeId, json)) ||
    (typeId === 'minecraft:crafting_shapeless' && serializeShapelessRecipe(recipeId, json)) ||
    (typeId === 'minecraft:smelting' && serializeSingleInputRecipe(recipeId, json, 'smelting')) ||
    (typeId === 'minecraft:blasting' && serializeSingleInputRecipe(recipeId, json, 'blasting')) ||
    (typeId === 'minecraft:smoking' && serializeSingleInputRecipe(recipeId, json, 'smoking')) ||
    (typeId === 'minecraft:campfire_cooking' && serializeSingleInputRecipe(recipeId, json, 'campfireCooking')) ||
    (typeId === 'minecraft:stonecutting' && serializeStonecuttingRecipe(recipeId, json)) ||
    (typeId === 'minecraft:smithing' && serializeSmithingRecipe(recipeId, json));

  return specialized || serializeCustomRecipe(recipeId, json);
}

function generateScript(edits: RecipeEdit[]): string {
  const lines = [
    '// Generated by Delightify',
    `// Exported at ${new Date().toISOString()}`,
    '',
    'ServerEvents.recipes(event => {',
  ];

  for (const edit of edits) {
    if (edit.editType === 'disable' || edit.editType === 'modify') {
      lines.push(`  event.remove({ id: ${quote(edit.recipeId)} });`);
    }

    if (edit.editType === 'disable') {
      lines.push('');
      continue;
    }

    const json = parseRecipeJson(edit.editedRecipe);
    if (!json) {
      throw new Error(`无法解析配方编辑 JSON: ${edit.recipeId}`);
    }
    lines.push(serializeRecipeBody(edit.recipeId, json));
    lines.push('');
  }

  lines.push('});', '');
  return lines.join('\n');
}

export async function exportKubejs(projectPath: string): Promise<ExportKubejsResult> {
  const dbPath = appPaths.projectDb(projectPath);
  const db = createProjectDbClient(dbPath);
  const exportedAt = new Date();
  const exportedAtIso = exportedAt.toISOString();
  const exportId = randomUUID();

  const editsResult = await db.execute(`
    SELECT *
    FROM recipe_edits
    ORDER BY updated_at ASC
  `);

  const edits: RecipeEdit[] = editsResult.rows.map((row: any) => ({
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
  }));

  const script = generateScript(edits);
  const targetDir = path.join(projectPath, 'kubejs', 'server_scripts', 'delightify');
  const targetPath = path.join(targetDir, 'generated_recipes.js');

  await fs.mkdir(targetDir, { recursive: true });

  let snapshotPath: string | undefined;
  try {
    await fs.access(targetPath);
    const snapshotDir = path.join(projectPath, '.delightify', 'exports', toTimestampSlug(exportedAt));
    await fs.mkdir(snapshotDir, { recursive: true });
    snapshotPath = path.join(snapshotDir, 'generated_recipes.js');
    await fs.copyFile(targetPath, snapshotPath);
  } catch {
    snapshotPath = undefined;
  }

  await fs.writeFile(targetPath, script, 'utf-8');

  await db.execute('BEGIN');
  try {
    for (const edit of edits) {
      await db.execute({
        sql: `
          UPDATE recipe_edits
          SET is_exported = 1, exported_at = ?
          WHERE edit_id = ?
        `,
        args: [exportedAtIso, edit.editId],
      });
    }

    await db.execute({
      sql: `
        INSERT INTO export_history
        (export_id, export_type, target_path, exported_edit_ids, exported_files, exported_at, is_success, error_message)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        exportId,
        'kubejs',
        targetPath,
        JSON.stringify(edits.map((edit) => edit.editId)),
        JSON.stringify([targetPath]),
        exportedAtIso,
        1,
        null,
      ],
    });

    await db.execute('COMMIT');
  } catch (error) {
    await db.execute('ROLLBACK');
    throw error;
  }

  return {
    exportId,
    targetPath,
    snapshotPath,
    exportedEditIds: edits.map((edit) => edit.editId),
    generatedFiles: [targetPath],
    exportedAt: exportedAtIso,
    scriptPreview: script,
  };
}
