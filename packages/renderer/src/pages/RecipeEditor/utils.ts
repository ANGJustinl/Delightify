import type { Recipe, RecipeTypeMetadata, RuntimeRecipeField } from '@delightify/shared';

export type EditorMode = 'create' | 'modify' | 'disable';

export interface PreviewSlotValue {
  item?: string;
  tag?: string;
  count?: number;
  chance?: number;
}

export interface RecipePreviewData {
  inputs: Array<PreviewSlotValue | null>;
  outputs: Array<PreviewSlotValue | null>;
  catalysts: Array<PreviewSlotValue | null>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseJsonObject(raw?: string): Record<string, unknown> | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');
}

export function buildDefaultRecipeId(recipeType: RecipeTypeMetadata): string {
  const source = recipeType.recipeTypeId.split(':').pop() || recipeType.displayName || 'recipe';
  const slug = slugify(source) || 'new_recipe';
  return `delightify:${slug}`;
}

export function createDraftFromType(recipeType: RecipeTypeMetadata): Record<string, unknown> {
  const draft = deepClone(recipeType.template || {});
  draft.type = recipeType.recipeTypeId;
  return draft;
}

export function ensureRecipeType(recipeType: RecipeTypeMetadata | null, draft: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!recipeType || !draft) return draft;
  return {
    ...draft,
    type: recipeType.recipeTypeId,
  };
}

export function deriveFieldLabel(field: RuntimeRecipeField): string {
  if (field.spec.description) {
    const [label] = field.spec.description.split('/');
    if (label?.trim()) {
      return label.trim();
    }
  }

  return field.key.replace(/_/g, ' ');
}

export function stringifyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function extractPreviewSlot(value: unknown): PreviewSlotValue | null {
  if (typeof value === 'string') {
    return { item: value, count: 1 };
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const resolved = extractPreviewSlot(entry);
      if (resolved) {
        return resolved;
      }
    }
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.item === 'string') {
    return {
      item: value.item,
      count: typeof value.count === 'number' ? value.count : 1,
      chance: typeof value.chance === 'number' ? value.chance : undefined,
    };
  }

  if (typeof value.tag === 'string') {
    return {
      tag: value.tag,
      count: typeof value.count === 'number' ? value.count : 1,
      chance: typeof value.chance === 'number' ? value.chance : undefined,
    };
  }

  if (Array.isArray(value.items)) {
    return extractPreviewSlot(value.items);
  }

  return null;
}

function getPatternRows(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string').slice(0, 3);
}

function getPatternSymbols(pattern: string[]): string[] {
  return Array.from(
    new Set(
      pattern
        .flatMap((row) => row.split(''))
        .filter((char) => char !== ' ' && char !== '.')
    )
  );
}

function buildInputPreview(recipeType: RecipeTypeMetadata, draft: Record<string, unknown>): Array<PreviewSlotValue | null> {
  if (recipeType.layoutKind === 'crafting_grid') {
    const pattern = getPatternRows(draft.pattern);
    const keyMap = isRecord(draft.key) ? draft.key : {};
    const slots: Array<PreviewSlotValue | null> = [];

    for (let row = 0; row < 3; row += 1) {
      const line = pattern[row] || '';
      for (let col = 0; col < 3; col += 1) {
        const char = line[col];
        if (!char || char === ' ' || char === '.') {
          slots.push(null);
          continue;
        }
        slots.push(extractPreviewSlot(keyMap[char]));
      }
    }

    return slots;
  }

  if (recipeType.layoutKind === 'ingredient_list') {
    const ingredients = Array.isArray(draft.ingredients) ? draft.ingredients : [];
    const count = Math.max(recipeType.inputSlots.length, ingredients.length);
    return Array.from({ length: count }, (_, index) => extractPreviewSlot(ingredients[index]));
  }

  return recipeType.inputSlots.map((slot) => extractPreviewSlot(draft[slot.fieldKey]));
}

function buildOutputPreview(recipeType: RecipeTypeMetadata, draft: Record<string, unknown>): Array<PreviewSlotValue | null> {
  if (recipeType.outputLayoutKind === 'multi_output') {
    const results = Array.isArray(draft.results) ? draft.results : [];
    const count = Math.max(recipeType.outputSlots.length, results.length);
    return Array.from({ length: count }, (_, index) => extractPreviewSlot(results[index]));
  }

  if (recipeType.outputLayoutKind === 'single_output') {
    return [extractPreviewSlot(draft.result)];
  }

  return [];
}

export function buildRecipePreview(recipeType: RecipeTypeMetadata | null, draft: Record<string, unknown> | null): RecipePreviewData {
  if (!recipeType || !draft) {
    return { inputs: [], outputs: [], catalysts: [] };
  }

  return {
    inputs: buildInputPreview(recipeType, draft),
    outputs: buildOutputPreview(recipeType, draft),
    catalysts: recipeType.catalystSlots.map((slot) => extractPreviewSlot(draft[slot.fieldKey])),
  };
}

export function getPatternKeyMap(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

export function getPatternSymbolsFromDraft(draft: Record<string, unknown> | null): string[] {
  if (!draft) return [];
  return getPatternSymbols(getPatternRows(draft.pattern));
}

export function setPatternSymbol(
  currentKey: Record<string, unknown>,
  symbol: string,
  nextValue: unknown
): Record<string, unknown> {
  return {
    ...currentKey,
    [symbol]: nextValue,
  };
}

export function createIngredientValue(kind: 'item' | 'tag', value: string): Record<string, unknown> {
  return kind === 'tag' ? { tag: value } : { item: value };
}

export function createItemStackValue(kind: 'item' | 'tag', value: string, count = 1, chance?: number): Record<string, unknown> {
  const base = kind === 'tag' ? { tag: value } : { item: value };
  return {
    ...base,
    count,
    ...(typeof chance === 'number' ? { chance } : {}),
  };
}

export function inferRecipeTypeIdFromRecipe(recipe: Recipe | RecipePreviewData | null, rawJson?: string): string | undefined {
  if (recipe && 'typeId' in recipe) {
    return recipe.typeId;
  }

  const parsed = parseJsonObject(rawJson);
  return typeof parsed?.type === 'string' ? parsed.type : undefined;
}

