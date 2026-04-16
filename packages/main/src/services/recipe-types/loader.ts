/**
 * 配方类型元数据加载服务
 *
 * 统一加载 config/recipe_types 下的 snake_case 磁盘配置，
 * 并归一化为 renderer/main 可共用的运行时 schema。
 */

import * as fs from 'fs/promises';
import { existsSync } from 'fs';
import * as path from 'path';
import type {
  DiskFieldSpec,
  DiskRecipeTypeConfig,
  FieldSpec,
  RecipeLayoutKind,
  RecipeOutputLayoutKind,
  RecipeTypeMetadata,
  RecipeTypeStats,
  RuntimeRecipeField,
  SlotSpec,
} from '@delightify/shared';

const metadataCache = new Map<string, RecipeTypeMetadata>();
let lastLoadTime = 0;
const CACHE_TTL = 5000;

const OUTPUT_FIELDS = new Set(['result', 'results']);
const CATALYST_FIELDS = new Set(['tool']);
const INPUT_SCALAR_FALLBACK_TYPES = new Set(['ingredient', 'item_stack', 'item_tag']);
const PRIMARY_SCALAR_TYPES = new Set(['string', 'integer', 'float', 'boolean']);

function getRecipeTypesDir(): string {
  const devPath = path.join(process.cwd(), 'config', 'recipe_types');
  const prodPath = path.join(__dirname, '..', '..', '..', 'config', 'recipe_types');

  return existsSync(devPath) ? devPath : prodPath;
}

function normalizeFieldSpec(spec: DiskFieldSpec): FieldSpec {
  return {
    required: Boolean(spec.required),
    type: spec.type,
    default: spec.default,
    description: spec.description,
    constant: spec.constant,
    minItems: spec.min_items,
    maxItems: spec.max_items,
    range: spec.range,
    unit: spec.unit,
  };
}

function createSlot(
  slotId: string,
  type: SlotSpec['type'],
  fieldKey: string,
  required: boolean,
  displayName?: string,
  position?: { row: number; col: number }
): SlotSpec {
  return {
    slotId,
    type,
    fieldKey,
    required,
    displayName,
    acceptsTag: true,
    position,
  };
}

function deriveInputLayout(
  fieldSpecs: Record<string, FieldSpec>,
  template: Record<string, unknown>
): { layoutKind: RecipeLayoutKind; inputSlots: SlotSpec[] } {
  if (fieldSpecs.pattern && fieldSpecs.key) {
    const slots: SlotSpec[] = [];
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 3; col += 1) {
        const index = row * 3 + col;
        slots.push(
          createSlot(`input_${index + 1}`, 'input', 'pattern', Boolean(fieldSpecs.pattern.required), undefined, {
            row,
            col,
          })
        );
      }
    }
    return { layoutKind: 'crafting_grid', inputSlots: slots };
  }

  if (fieldSpecs.ingredients) {
    const inferredCount =
      fieldSpecs.ingredients.maxItems ||
      (Array.isArray(template.ingredients) ? template.ingredients.length : undefined) ||
      9;
    const slotCount = Math.max(1, Math.min(inferredCount, 9));
    const slots = Array.from({ length: slotCount }, (_, index) =>
      createSlot(
        `input_${index + 1}`,
        'input',
        'ingredients',
        index === 0 ? Boolean(fieldSpecs.ingredients.required) : false,
        undefined,
        { row: Math.floor(index / 3), col: index % 3 }
      )
    );

    return { layoutKind: 'ingredient_list', inputSlots: slots };
  }

  if (fieldSpecs.base && fieldSpecs.addition) {
    return {
      layoutKind: 'dual_input',
      inputSlots: [
        createSlot('base', 'input', 'base', Boolean(fieldSpecs.base.required), '基础物品', { row: 0, col: 0 }),
        createSlot('addition', 'input', 'addition', Boolean(fieldSpecs.addition.required), '附加材料', { row: 0, col: 1 }),
      ],
    };
  }

  if (fieldSpecs.ingredient) {
    return {
      layoutKind: 'single_input',
      inputSlots: [createSlot('ingredient', 'input', 'ingredient', Boolean(fieldSpecs.ingredient.required), '输入物品', { row: 0, col: 0 })],
    };
  }

  const fallbackFields = Object.entries(fieldSpecs).filter(([fieldKey, spec]) => {
    if (fieldKey === 'type' || OUTPUT_FIELDS.has(fieldKey) || CATALYST_FIELDS.has(fieldKey)) {
      return false;
    }
    return INPUT_SCALAR_FALLBACK_TYPES.has(spec.type);
  });

  if (fallbackFields.length > 0) {
    return {
      layoutKind: 'generic',
      inputSlots: fallbackFields.map(([fieldKey, spec], index) =>
        createSlot(fieldKey, 'input', fieldKey, Boolean(spec.required), fieldKey, {
          row: Math.floor(index / 3),
          col: index % 3,
        })
      ),
    };
  }

  return { layoutKind: 'generic', inputSlots: [] };
}

function deriveOutputLayout(
  fieldSpecs: Record<string, FieldSpec>,
  template: Record<string, unknown>
): { outputLayoutKind: RecipeOutputLayoutKind; outputSlots: SlotSpec[] } {
  if (fieldSpecs.results) {
    const inferredCount =
      fieldSpecs.results.maxItems ||
      (Array.isArray(template.results) ? template.results.length : undefined) ||
      4;
    const slotCount = Math.max(1, Math.min(inferredCount, 9));
    return {
      outputLayoutKind: 'multi_output',
      outputSlots: Array.from({ length: slotCount }, (_, index) =>
        createSlot(`output_${index + 1}`, 'output', 'results', index === 0 ? Boolean(fieldSpecs.results.required) : false, undefined, {
          row: Math.floor(index / 3),
          col: index % 3,
        })
      ),
    };
  }

  if (fieldSpecs.result) {
    return {
      outputLayoutKind: 'single_output',
      outputSlots: [createSlot('result', 'output', 'result', Boolean(fieldSpecs.result.required), '输出物品', { row: 0, col: 0 })],
    };
  }

  return { outputLayoutKind: 'none', outputSlots: [] };
}

function deriveCatalystSlots(fieldSpecs: Record<string, FieldSpec>): SlotSpec[] {
  if (!fieldSpecs.tool) {
    return [];
  }

  return [createSlot('tool', 'catalyst', 'tool', Boolean(fieldSpecs.tool.required), '工具', { row: 0, col: 0 })];
}

function deriveEditorFields(fieldOrder: string[], fieldSpecs: Record<string, FieldSpec>): RuntimeRecipeField[] {
  return fieldOrder.map((key) => {
    const spec = fieldSpecs[key];
    const section =
      key === 'type' ||
      OUTPUT_FIELDS.has(key) ||
      CATALYST_FIELDS.has(key) ||
      PRIMARY_SCALAR_TYPES.has(spec.type) ||
      INPUT_SCALAR_FALLBACK_TYPES.has(spec.type) ||
      key === 'pattern' ||
      key === 'ingredients' ||
      key === 'base' ||
      key === 'addition'
        ? 'primary'
        : 'advanced';

    return { key, spec, section };
  });
}

function normalizeRecipeTypeConfig(config: DiskRecipeTypeConfig, filePath: string): RecipeTypeMetadata[] {
  const modId = config.mod_info.mod_id;
  const modName = config.mod_info.mod_name;

  return (config.recipe_types || []).map((recipeType) => {
    const fieldOrder = Object.keys(recipeType.field_specs || {});
    const fieldSpecs = Object.fromEntries(
      fieldOrder.map((fieldKey) => [fieldKey, normalizeFieldSpec(recipeType.field_specs[fieldKey])])
    );
    const { layoutKind, inputSlots } = deriveInputLayout(fieldSpecs, recipeType.template || {});
    const { outputLayoutKind, outputSlots } = deriveOutputLayout(fieldSpecs, recipeType.template || {});
    const catalystSlots = deriveCatalystSlots(fieldSpecs);

    return {
      recipeTypeId: recipeType.recipe_type_id,
      displayName: recipeType.display_name,
      description: recipeType.description,
      icon: recipeType.icon,
      template: recipeType.template || {},
      fieldSpecs,
      fieldOrder,
      editorFields: deriveEditorFields(fieldOrder, fieldSpecs),
      layoutKind,
      outputLayoutKind,
      inputSlots,
      outputSlots,
      catalystSlots,
      suitableFor: recipeType.suitable_for,
      modId,
      modName,
      examples: recipeType.examples,
      sourceFile: filePath,
    };
  });
}

async function loadRecipeTypeFile(filePath: string): Promise<RecipeTypeMetadata[]> {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    const config = JSON.parse(content) as DiskRecipeTypeConfig;
    return normalizeRecipeTypeConfig(config, filePath);
  } catch (error) {
    console.error(`[RecipeTypes] Failed to load ${filePath}:`, error);
    return [];
  }
}

export async function loadAllRecipeTypes(): Promise<RecipeTypeMetadata[]> {
  const now = Date.now();
  if (now - lastLoadTime < CACHE_TTL && metadataCache.size > 0) {
    return Array.from(metadataCache.values());
  }

  const recipeTypesDir = getRecipeTypesDir();
  const allTypes: RecipeTypeMetadata[] = [];

  try {
    for (const subdir of ['builtin', 'custom']) {
      const dir = path.join(recipeTypesDir, subdir);
      const files = await fs.readdir(dir).catch(() => []);
      for (const file of files) {
        if (!file.endsWith('.json')) continue;
        const filePath = path.join(dir, file);
        const types = await loadRecipeTypeFile(filePath);
        allTypes.push(...types);
      }
    }

    metadataCache.clear();
    for (const recipeType of allTypes) {
      metadataCache.set(recipeType.recipeTypeId, recipeType);
    }
    lastLoadTime = now;

    console.log(`[RecipeTypes] Loaded ${allTypes.length} recipe types`);
    return allTypes;
  } catch (error) {
    console.error('[RecipeTypes] Failed to load recipe types:', error);
    return [];
  }
}

export async function getRecipeType(recipeTypeId: string): Promise<RecipeTypeMetadata | null> {
  if (metadataCache.size === 0) {
    await loadAllRecipeTypes();
  }
  return metadataCache.get(recipeTypeId) || null;
}

export async function getRecipeTypesByMod(modId: string): Promise<RecipeTypeMetadata[]> {
  const recipeTypes = await loadAllRecipeTypes();
  return recipeTypes.filter((recipeType) => recipeType.modId === modId);
}

export function clearRecipeTypeCache(): void {
  metadataCache.clear();
  lastLoadTime = 0;
  console.log('[RecipeTypes] Cache cleared');
}

export async function getAllRecipeTypeIds(): Promise<string[]> {
  const recipeTypes = await loadAllRecipeTypes();
  return recipeTypes.map((recipeType) => recipeType.recipeTypeId);
}

export async function getRecipeTypeStats(): Promise<RecipeTypeStats> {
  const recipeTypes = await loadAllRecipeTypes();
  const byMod: Record<string, number> = {};

  for (const recipeType of recipeTypes) {
    byMod[recipeType.modId] = (byMod[recipeType.modId] || 0) + 1;
  }

  return {
    total: recipeTypes.length,
    byMod,
  };
}
