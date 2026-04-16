/**
 * Recipe types - v3.0
 *
 * 配方元数据、配方查询、编辑与导出相关的共享类型
 */

// ============================================================================
// 配方类型磁盘配置模型（snake_case）
// ============================================================================

export interface DiskFieldSpec {
  required: boolean;
  type: 'string' | 'integer' | 'float' | 'boolean' | 'array' | 'object' | 'ingredient' | 'item_stack' | 'item_tag';
  default?: unknown;
  description?: string;
  constant?: string;
  min_items?: number;
  max_items?: number;
  range?: [number, number];
  unit?: string;
}

export interface DiskRecipeTypeDefinition {
  recipe_type_id: string;
  display_name: string;
  description?: string;
  icon?: string;
  template: Record<string, unknown>;
  field_specs: Record<string, DiskFieldSpec>;
  suitable_for?: SuitableFor;
  incompatible_with?: Record<string, unknown>;
  prompt_template?: {
    description?: string;
    template: string;
  };
  examples?: Array<{
    name: string;
    recipe: Record<string, unknown>;
  }>;
}

export interface DiskRecipeTypeConfig {
  mod_info: {
    mod_id: string;
    mod_name: string;
    version?: string;
    description?: string;
  };
  recipe_types: DiskRecipeTypeDefinition[];
}

// ============================================================================
// 运行时归一化模型（camelCase）
// ============================================================================

export type RecipeLayoutKind =
  | 'crafting_grid'
  | 'ingredient_list'
  | 'single_input'
  | 'dual_input'
  | 'generic';

export type RecipeOutputLayoutKind = 'single_output' | 'multi_output' | 'none';

/** 字段定义 */
export interface FieldSpec {
  required: boolean;
  type: 'string' | 'integer' | 'float' | 'boolean' | 'array' | 'object' | 'ingredient' | 'item_stack' | 'item_tag';
  default?: unknown;
  description?: string;
  constant?: string;
  minItems?: number;
  maxItems?: number;
  range?: [number, number];
  unit?: string;
}

export interface RuntimeRecipeField {
  key: string;
  spec: FieldSpec;
  section: 'primary' | 'advanced';
}

/** 槽位定义 */
export interface SlotSpec {
  slotId: string;
  type: 'input' | 'output' | 'catalyst' | 'fluid';
  fieldKey: string;
  displayName?: string;
  required: boolean;
  acceptsTag?: boolean;
  position?: { row: number; col: number };
}

/** 适用场景 */
export interface SuitableFor {
  itemCategories?: string[];
  keywords?: string[];
  inputCount?: { min: number; max: number };
  outputCount?: { min: number; max: number };
  typicalPatterns?: string[];
}

/** 配方类型元数据 */
export interface RecipeTypeMetadata {
  recipeTypeId: string;
  displayName: string;
  description?: string;
  icon?: string;
  template: Record<string, unknown>;
  fieldSpecs: Record<string, FieldSpec>;
  fieldOrder: string[];
  editorFields: RuntimeRecipeField[];
  layoutKind: RecipeLayoutKind;
  outputLayoutKind: RecipeOutputLayoutKind;
  inputSlots: SlotSpec[];
  outputSlots: SlotSpec[];
  catalystSlots: SlotSpec[];
  suitableFor?: SuitableFor;
  modId: string;
  modName?: string;
  examples?: Array<{
    name: string;
    recipe: Record<string, unknown>;
  }>;
  sourceFile?: string;
}

/** 配方类型配置文件结构（运行时） */
export interface RecipeTypeConfig {
  modInfo: {
    modId: string;
    modName: string;
    version?: string;
    description?: string;
  };
  recipeTypes: RecipeTypeMetadata[];
}

export interface RecipeTypeStats {
  total: number;
  byMod: Record<string, number>;
}

// ============================================================================
// 配方数据（来自数据库）
// ============================================================================

export interface Recipe {
  recipeId: string;
  typeId: string;
  modid: string;
  hash: string;
  rawJson?: string;
  unparsed: boolean;
}

export type RecipeRelatedDirection = 'input' | 'output' | 'both';

export interface RecipeQueryParams {
  search?: string;
  modid?: string;
  typeId?: string;
  page?: number;
  pageSize?: number;
}

export interface RecipeTypeInfo {
  typeId: string;
  displayName: string;
  recipeCount: number;
  icon?: string;
  modId?: string;
  layoutKind?: RecipeLayoutKind;
}

export interface RelatedRecipeResult {
  recipes: Recipe[];
  direction: RecipeRelatedDirection;
  itemId: string;
}

// ============================================================================
// 配方编辑与导出
// ============================================================================

export interface RecipeEdit {
  editId: string;
  recipeId: string;
  editType: 'create' | 'modify' | 'disable' | 'delete' | 'restore';
  originalRecipe?: string;
  editedRecipe: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  isExported: boolean;
  exportedAt?: string;
  typeId?: string;
  modid?: string;
}

export interface RecipeEditSaveRequest {
  editId?: string;
  recipeId: string;
  editType: 'create' | 'modify' | 'disable';
  originalRecipe?: string;
  editedRecipe: string;
  description?: string;
}

export interface ExportKubejsResult {
  exportId: string;
  targetPath: string;
  snapshotPath?: string;
  exportedEditIds: string[];
  generatedFiles: string[];
  exportedAt: string;
  scriptPreview?: string;
}
