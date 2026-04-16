import type { RecipeRelatedDirection } from '@delightify/shared';

type RecipeJson = Record<string, unknown>;

interface RecipeSlotValue {
  item?: string;
  tag?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseRecipeJson(rawJson?: string): RecipeJson | null {
  if (!rawJson) return null;
  try {
    return JSON.parse(rawJson) as RecipeJson;
  } catch {
    return null;
  }
}

export function extractSlotValue(value: unknown): RecipeSlotValue | null {
  if (!value) return null;

  if (typeof value === 'string') {
    return { item: value };
  }

  if (Array.isArray(value)) {
    for (const entry of value) {
      const extracted = extractSlotValue(entry);
      if (extracted) return extracted;
    }
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  if (typeof value.item === 'string') {
    return { item: value.item };
  }

  if (typeof value.id === 'string') {
    return { item: value.id };
  }

  if (typeof value.tag === 'string') {
    return { tag: value.tag };
  }

  if (Array.isArray(value.items)) {
    return extractSlotValue(value.items);
  }

  if (Array.isArray(value.results) && value.results.length > 0) {
    return extractSlotValue(value.results[0]);
  }

  return null;
}

export function extractRecipeItemIds(json: RecipeJson | null): { inputs: string[]; outputs: string[] } {
  const inputs: string[] = [];
  const outputs: string[] = [];

  if (!json) {
    return { inputs, outputs };
  }

  if (Array.isArray(json.pattern) && isRecord(json.key)) {
    for (const rowValue of json.pattern) {
      if (typeof rowValue !== 'string') continue;
      for (const char of rowValue) {
        if (char === ' ' || char === '.') continue;
        const extracted = extractSlotValue(json.key[char]);
        if (extracted?.item) inputs.push(extracted.item);
        if (extracted?.tag) inputs.push(`tag:${extracted.tag}`);
      }
    }
  }

  if (Array.isArray(json.ingredients)) {
    for (const ingredient of json.ingredients) {
      const extracted = extractSlotValue(ingredient);
      if (extracted?.item) inputs.push(extracted.item);
      if (extracted?.tag) inputs.push(`tag:${extracted.tag}`);
    }
  }

  for (const fieldName of ['ingredient', 'base', 'addition', 'tool']) {
    const extracted = extractSlotValue(json[fieldName]);
    if (extracted?.item) inputs.push(extracted.item);
    if (extracted?.tag) inputs.push(`tag:${extracted.tag}`);
  }

  const singleResult = extractSlotValue(json.result);
  if (singleResult?.item) outputs.push(singleResult.item);
  if (singleResult?.tag) outputs.push(`tag:${singleResult.tag}`);

  if (Array.isArray(json.results)) {
    for (const resultEntry of json.results) {
      const extracted = extractSlotValue(resultEntry);
      if (extracted?.item) outputs.push(extracted.item);
      if (extracted?.tag) outputs.push(`tag:${extracted.tag}`);
    }
  }

  return { inputs, outputs };
}

export function recipeMatchesItem(
  rawJson: string | undefined,
  itemId: string,
  direction: RecipeRelatedDirection
): boolean {
  const json = parseRecipeJson(rawJson);
  const { inputs, outputs } = extractRecipeItemIds(json);
  const normalizedItemId = itemId.startsWith('tag:') ? itemId : itemId;
  const inputMatch = inputs.includes(normalizedItemId);
  const outputMatch = outputs.includes(normalizedItemId);

  if (direction === 'input') return inputMatch;
  if (direction === 'output') return outputMatch;
  return inputMatch || outputMatch;
}

export function inferRecipeTypeId(rawJson: string | undefined): string | undefined {
  const json = parseRecipeJson(rawJson);
  return typeof json?.type === 'string' ? json.type : undefined;
}
