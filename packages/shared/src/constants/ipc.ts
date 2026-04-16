// IPC channel constants - v2.1
// 根据 reference_sql/export.sqlite 样例调整

export const IPC_CHANNELS = {
  // Project management
  PROJECT_LIST: 'project:list',
  PROJECT_OPEN: 'project:open',
  PROJECT_CREATE: 'project:create',
  PROJECT_GET_CURRENT: 'project:get-current',
  PROJECT_UPDATE: 'project:update',
  PROJECT_DELETE: 'project:delete',
  PROJECT_SELECT_DIRECTORY: 'project:select-directory',
  PROJECT_GET_STATS: 'project:get-stats',

  // Mod data import
  MOD_DATA_DETECT: 'mod-data:detect',
  MOD_DATA_VALIDATE: 'mod-data:validate',
  MOD_DATA_IMPORT: 'mod-data:import',
  MOD_DATA_IMPORT_PROGRESS: 'mod-data:import:progress',
  MOD_DATA_GET_IMPORT_HISTORY: 'mod-data:get-import-history',

  // Item queries
  ITEMS_QUERY: 'items:query',
  ITEMS_GET_BY_MOD: 'items:get-by-mod',
  ITEMS_GET_DETAIL: 'items:get-detail',

  // Tag & Mod queries
  TAGS_QUERY: 'tags:query',
  MODS_QUERY: 'mods:query',

  // Recipe queries
  RECIPES_QUERY: 'recipes:query',
  RECIPES_GET_TYPES: 'recipes:get-types',
  RECIPES_GET_DETAIL: 'recipes:get-detail',
  RECIPES_GET_RELATED: 'recipes:get-related',

  // Recipe type metadata
  RECIPE_TYPES_GET_ALL: 'recipe-types:get-all',
  RECIPE_TYPES_GET: 'recipe-types:get',
  RECIPE_TYPES_GET_BY_MOD: 'recipe-types:get-by-mod',
  RECIPE_TYPES_CLEAR_CACHE: 'recipe-types:clear-cache',
  RECIPE_TYPES_GET_STATS: 'recipe-types:get-stats',

  // Recipe editing
  RECIPE_EDIT_CREATE: 'recipe-edit:create',
  RECIPE_EDIT_UPDATE: 'recipe-edit:update',
  RECIPE_EDIT_DELETE: 'recipe-edit:delete',
  RECIPE_EDIT_LIST: 'recipe-edit:list',
  RECIPE_EDIT_GET: 'recipe-edit:get',
  RECIPE_EDIT_SAVE: 'recipe-edit:save',

  // Export
  EXPORT_KUBEJS: 'export:kubejs',
  EXPORT_DATAPACK: 'export:datapack',

  // Debug
  DEBUG_DB_TABLES: 'debug:db-tables',
  DEBUG_DB_QUERY: 'debug:db-query',
  DEBUG_CLEAR_DATA: 'debug:clear-data',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
