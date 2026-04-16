import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { Recipe, RecipeEdit, RecipeTypeMetadata, RuntimeRecipeField } from '@delightify/shared';
import { useI18n } from '../../i18n';
import { electronAPI } from '../../ipc';
import ItemIcon from '../../components/ItemIcon';
import SearchableSelect from '../../components/SearchableSelect';
import { useProjectStore } from '../../store/projectStore';
import styles from './style.module.css';
import {
  buildDefaultRecipeId,
  buildRecipePreview,
  createDraftFromType,
  createIngredientValue,
  createItemStackValue,
  deepClone,
  deriveFieldLabel,
  EditorMode,
  ensureRecipeType,
  extractPreviewSlot,
  getPatternKeyMap,
  getPatternSymbolsFromDraft,
  parseJsonObject,
  setPatternSymbol,
  stringifyJson,
} from './utils';

interface EditorLocationState {
  mode?: EditorMode;
  recipeId?: string;
  editId?: string;
  typeId?: string;
}

interface BannerState {
  tone: 'info' | 'success' | 'error';
  text: string;
}

interface IngredientEditorProps {
  value: unknown;
  disabled?: boolean;
  onChange: (value: unknown) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getInputString(value: unknown, kind: 'item' | 'tag'): string {
  if (typeof value === 'string' && kind === 'item') {
    return value;
  }

  if (isRecord(value) && typeof value[kind] === 'string') {
    return value[kind] as string;
  }

  return '';
}

function getCountValue(value: unknown): number {
  if (isRecord(value) && typeof value.count === 'number' && Number.isFinite(value.count)) {
    return value.count;
  }
  return 1;
}

function getChanceValue(value: unknown): string {
  if (isRecord(value) && typeof value.chance === 'number' && Number.isFinite(value.chance)) {
    return String(value.chance);
  }
  return '';
}

function IngredientEditor({ value, disabled = false, onChange }: IngredientEditorProps): React.ReactElement {
  const mode = isRecord(value) && typeof value.tag === 'string' ? 'tag' : 'item';
  const inputValue = getInputString(value, mode);

  return (
    <div className={styles.compoundField}>
      <div className={styles.pillGroup}>
        <button
          type="button"
          className={`${styles.pillButton} ${mode === 'item' ? styles.pillButtonActive : ''}`}
          onClick={() => onChange(createIngredientValue('item', getInputString(value, 'item') || 'minecraft:air'))}
          disabled={disabled}
        >
          物品
        </button>
        <button
          type="button"
          className={`${styles.pillButton} ${mode === 'tag' ? styles.pillButtonActive : ''}`}
          onClick={() => onChange(createIngredientValue('tag', getInputString(value, 'tag') || 'minecraft:planks'))}
          disabled={disabled}
        >
          标签
        </button>
      </div>
      <input
        className={styles.input}
        value={inputValue}
        disabled={disabled}
        onChange={(event) => onChange(createIngredientValue(mode, event.target.value))}
        placeholder={mode === 'tag' ? 'minecraft:logs' : 'minecraft:iron_ingot'}
      />
    </div>
  );
}

interface ItemStackEditorProps {
  value: unknown;
  disabled?: boolean;
  onChange: (value: unknown) => void;
}

function ItemStackEditor({ value, disabled = false, onChange }: ItemStackEditorProps): React.ReactElement {
  const mode = isRecord(value) && typeof value.tag === 'string' ? 'tag' : 'item';
  const inputValue = getInputString(value, mode);
  const count = getCountValue(value);
  const chance = getChanceValue(value);

  return (
    <div className={styles.compoundField}>
      <div className={styles.pillGroup}>
        <button
          type="button"
          className={`${styles.pillButton} ${mode === 'item' ? styles.pillButtonActive : ''}`}
          onClick={() => onChange(createItemStackValue('item', getInputString(value, 'item') || 'minecraft:air', count))}
          disabled={disabled}
        >
          物品
        </button>
        <button
          type="button"
          className={`${styles.pillButton} ${mode === 'tag' ? styles.pillButtonActive : ''}`}
          onClick={() => onChange(createItemStackValue('tag', getInputString(value, 'tag') || 'minecraft:logs', count))}
          disabled={disabled}
        >
          标签
        </button>
      </div>
      <div className={styles.inlineGrid}>
        <input
          className={styles.input}
          value={inputValue}
          disabled={disabled}
          onChange={(event) =>
            onChange(createItemStackValue(mode, event.target.value, count, chance ? Number(chance) : undefined))
          }
          placeholder={mode === 'tag' ? 'minecraft:logs' : 'minecraft:diamond'}
        />
        <input
          className={styles.input}
          type="number"
          min={1}
          value={count}
          disabled={disabled}
          onChange={(event) =>
            onChange(createItemStackValue(mode, inputValue, Number(event.target.value) || 1, chance ? Number(chance) : undefined))
          }
          placeholder="数量"
        />
        <input
          className={styles.input}
          type="number"
          step="0.01"
          min={0}
          max={1}
          value={chance}
          disabled={disabled}
          onChange={(event) =>
            onChange(
              createItemStackValue(
                mode,
                inputValue,
                count,
                event.target.value === '' ? undefined : Number(event.target.value)
              )
            )
          }
          placeholder="概率"
        />
      </div>
    </div>
  );
}

interface JsonFieldEditorProps {
  value: unknown;
  disabled?: boolean;
  placeholder?: string;
  onChange: (value: unknown) => void;
}

function JsonFieldEditor({
  value,
  disabled = false,
  placeholder = '{}',
  onChange,
}: JsonFieldEditorProps): React.ReactElement {
  const [text, setText] = useState(() => stringifyJson(value ?? {}));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText(stringifyJson(value ?? {}));
    setError(null);
  }, [value]);

  const applyValue = () => {
    try {
      onChange(JSON.parse(text));
      setError(null);
    } catch {
      setError('JSON 格式无效，未应用本次修改。');
    }
  };

  return (
    <div className={styles.jsonField}>
      <textarea
        className={styles.textarea}
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        rows={6}
      />
      <div className={styles.jsonFieldFooter}>
        {error ? <span className={styles.inlineError}>{error}</span> : <span className={styles.helperText}>支持直接编辑 JSON。</span>}
        <button type="button" className={styles.btnGhost} onClick={applyValue} disabled={disabled}>
          应用字段 JSON
        </button>
      </div>
    </div>
  );
}

interface PreviewSlotCardProps {
  label: string;
  slot: ReturnType<typeof extractPreviewSlot>;
}

function PreviewSlotCard({ label, slot }: PreviewSlotCardProps): React.ReactElement {
  const itemId = slot?.item || (slot?.tag ? `tag:${slot.tag}` : '');
  const title = slot?.item || (slot?.tag ? `#${slot.tag}` : '空槽位');

  return (
    <div className={`${styles.previewSlot} ${slot ? '' : styles.previewSlotEmpty}`} title={title}>
      <div className={styles.previewSlotIcon}>
        {slot ? <ItemIcon itemId={itemId} size={40} /> : <span className={styles.previewPlaceholder}>+</span>}
        {slot && (slot.count || 1) > 1 && <span className={styles.previewSlotBadge}>x{slot.count}</span>}
      </div>
      <span className={styles.previewSlotLabel}>{label}</span>
      <span className={styles.previewSlotValue}>{slot?.item || (slot?.tag ? `#${slot.tag}` : '未设置')}</span>
      {typeof slot?.chance === 'number' && <span className={styles.previewSlotMeta}>{Math.round(slot.chance * 100)}%</span>}
    </div>
  );
}

export default function RecipeEditorPage(): React.ReactElement {
  const { t } = useI18n();
  const location = useLocation();
  const { currentProject } = useProjectStore();

  const [recipeTypes, setRecipeTypes] = useState<RecipeTypeMetadata[]>([]);
  const [savedEdits, setSavedEdits] = useState<RecipeEdit[]>([]);
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [editorMode, setEditorMode] = useState<EditorMode>('create');
  const [currentRecipe, setCurrentRecipe] = useState<Recipe | null>(null);
  const [activeEditId, setActiveEditId] = useState<string | null>(null);
  const [draftRecipeId, setDraftRecipeId] = useState('');
  const [draftJson, setDraftJson] = useState<Record<string, unknown> | null>(null);
  const [description, setDescription] = useState('');
  const [baselineRecipeId, setBaselineRecipeId] = useState('');
  const [baselineJson, setBaselineJson] = useState<Record<string, unknown> | null>(null);
  const [baselineDescription, setBaselineDescription] = useState('');
  const [rawJsonText, setRawJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [exportResult, setExportResult] = useState<{ targetPath: string; snapshotPath?: string; scriptPreview?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const recipeTypeMap = useMemo(
    () => new Map(recipeTypes.map((recipeType) => [recipeType.recipeTypeId, recipeType])),
    [recipeTypes]
  );
  const currentType = selectedTypeId ? recipeTypeMap.get(selectedTypeId) || null : null;
  const activeEdit = useMemo(
    () => savedEdits.find((edit) => edit.editId === activeEditId) || null,
    [activeEditId, savedEdits]
  );

  const primaryFields = useMemo(
    () => currentType?.editorFields.filter((field) => field.section === 'primary') || [],
    [currentType]
  );
  const advancedFields = useMemo(
    () => currentType?.editorFields.filter((field) => field.section === 'advanced') || [],
    [currentType]
  );
  const preview = useMemo(
    () => buildRecipePreview(currentType, draftJson),
    [currentType, draftJson]
  );

  useEffect(() => {
    setRawJsonText(draftJson ? stringifyJson(draftJson) : '');
    setJsonError(null);
  }, [draftJson]);

  const setBaseline = useCallback((nextRecipeId: string, nextDraft: Record<string, unknown> | null, nextDescription: string) => {
    setBaselineRecipeId(nextRecipeId);
    setBaselineJson(nextDraft ? deepClone(nextDraft) : null);
    setBaselineDescription(nextDescription);
  }, []);

  const refreshSavedEdits = useCallback(async () => {
    if (!currentProject) return;
    const result = await electronAPI().recipeEditsList(currentProject.path);
    if (result.success && result.data) {
      setSavedEdits(result.data);
    }
  }, [currentProject]);

  const startCreateMode = useCallback((typeId?: string) => {
    const fallbackType = recipeTypes[0] || null;
    const nextType = (typeId ? recipeTypeMap.get(typeId) : null) || fallbackType;
    if (!nextType) {
      setBanner({ tone: 'error', text: '没有可用的配方类型，请先检查 config/recipe_types。' });
      return;
    }

    const nextDraft = createDraftFromType(nextType);
    const nextRecipeId = buildDefaultRecipeId(nextType);
    setEditorMode('create');
    setCurrentRecipe(null);
    setSelectedTypeId(nextType.recipeTypeId);
    setActiveEditId(null);
    setDescription('');
    setDraftRecipeId(nextRecipeId);
    setDraftJson(nextDraft);
    setBaseline(nextRecipeId, nextDraft, '');
    setBanner(null);
  }, [recipeTypeMap, recipeTypes, setBaseline]);

  const loadRecipeSource = useCallback((recipe: Recipe, mode: EditorMode) => {
    const nextType = recipeTypeMap.get(recipe.typeId) || null;
    const nextDraft = ensureRecipeType(nextType, parseJsonObject(recipe.rawJson) || (nextType ? createDraftFromType(nextType) : {}));
    setCurrentRecipe(recipe);
    setEditorMode(mode);
    setSelectedTypeId(recipe.typeId);
    setActiveEditId(null);
    setDescription('');
    setDraftRecipeId(recipe.recipeId);
    setDraftJson(nextDraft);
    setBaseline(recipe.recipeId, nextDraft, '');
    setBanner(null);
  }, [recipeTypeMap, setBaseline]);

  const openSavedEdit = useCallback(async (edit: RecipeEdit) => {
    if (!currentProject) return;

    const parsedEditedRecipe = parseJsonObject(edit.editedRecipe);
    const parsedOriginalRecipe = parseJsonObject(edit.originalRecipe);
    const inferredTypeId =
      edit.typeId ||
      (typeof parsedEditedRecipe?.type === 'string' ? parsedEditedRecipe.type : undefined) ||
      (typeof parsedOriginalRecipe?.type === 'string' ? parsedOriginalRecipe.type : undefined) ||
      '';
    const nextType = (inferredTypeId ? recipeTypeMap.get(inferredTypeId) : null) || null;
    const nextDraft = ensureRecipeType(nextType, parsedEditedRecipe || (nextType ? createDraftFromType(nextType) : {}));
    const nextMode: EditorMode = edit.editType === 'disable' ? 'disable' : edit.editType === 'create' ? 'create' : 'modify';

    let sourceRecipe: Recipe | null = null;
    if (nextMode !== 'create') {
      const recipeResult = await electronAPI().recipesGetDetail(currentProject.path, edit.recipeId);
      if (recipeResult.success) {
        sourceRecipe = recipeResult.data || null;
      }
    }

    setCurrentRecipe(sourceRecipe);
    setEditorMode(nextMode);
    setSelectedTypeId(nextType?.recipeTypeId || sourceRecipe?.typeId || '');
    setActiveEditId(edit.editId);
    setDescription(edit.description || '');
    setDraftRecipeId(edit.recipeId);
    setDraftJson(nextDraft);
    setBaseline(edit.recipeId, nextDraft, edit.description || '');
    setBanner(null);
  }, [currentProject, recipeTypeMap, setBaseline]);

  useEffect(() => {
    const state = (location.state || {}) as EditorLocationState;

    if (!currentProject) {
      return;
    }

    let canceled = false;

    const loadInitialData = async () => {
      setIsLoading(true);
      setBanner(null);

      try {
        const [typesResult, editsResult] = await Promise.all([
          electronAPI().recipeTypesGetAll(),
          electronAPI().recipeEditsList(currentProject.path),
        ]);

        if (canceled) return;

        const loadedTypes = typesResult.success && typesResult.data ? typesResult.data : [];
        const loadedEdits = editsResult.success && editsResult.data ? editsResult.data : [];

        setRecipeTypes(loadedTypes);
        setSavedEdits(loadedEdits);

        const metadataById = new Map(loadedTypes.map((recipeType) => [recipeType.recipeTypeId, recipeType]));
        const openCreate = (typeId?: string) => {
          const nextType = (typeId ? metadataById.get(typeId) : null) || loadedTypes[0] || null;
          if (!nextType) {
            setBanner({ tone: 'error', text: '没有可用的配方类型，请先检查配置文件。' });
            return;
          }
          const nextDraft = createDraftFromType(nextType);
          const nextRecipeId = buildDefaultRecipeId(nextType);
          setEditorMode('create');
          setCurrentRecipe(null);
          setSelectedTypeId(nextType.recipeTypeId);
          setActiveEditId(null);
          setDescription('');
          setDraftRecipeId(nextRecipeId);
          setDraftJson(nextDraft);
          setBaseline(nextRecipeId, nextDraft, '');
        };

        if (state.editId) {
          const matchedEdit = loadedEdits.find((edit) => edit.editId === state.editId);
          if (matchedEdit) {
            await openSavedEdit(matchedEdit);
            return;
          }
        }

        if (state.recipeId) {
          const matchedEdit = loadedEdits.find((edit) => edit.recipeId === state.recipeId);
          if (matchedEdit) {
            await openSavedEdit(matchedEdit);
            return;
          }

          const recipeResult = await electronAPI().recipesGetDetail(currentProject.path, state.recipeId);
          if (canceled) return;

          if (recipeResult.success && recipeResult.data) {
            const nextMode = state.mode === 'disable' ? 'disable' : 'modify';
            const sourceRecipe = recipeResult.data;
            const nextType = metadataById.get(sourceRecipe.typeId) || null;
            const nextDraft = ensureRecipeType(nextType, parseJsonObject(sourceRecipe.rawJson) || (nextType ? createDraftFromType(nextType) : {}));
            setCurrentRecipe(sourceRecipe);
            setEditorMode(nextMode);
            setSelectedTypeId(sourceRecipe.typeId);
            setActiveEditId(null);
            setDescription('');
            setDraftRecipeId(sourceRecipe.recipeId);
            setDraftJson(nextDraft);
            setBaseline(sourceRecipe.recipeId, nextDraft, '');
            return;
          }
        }

        openCreate(state.typeId);
      } catch (error) {
        if (!canceled) {
          setBanner({
            tone: 'error',
            text: error instanceof Error ? error.message : '初始化配方编辑器失败。',
          });
        }
      } finally {
        if (!canceled) {
          setIsLoading(false);
        }
      }
    };

    void loadInitialData();

    return () => {
      canceled = true;
    };
  }, [currentProject, location.state, openSavedEdit, setBaseline]);

  const updateDraftField = useCallback((fieldKey: string, value: unknown) => {
    setDraftJson((previous) => {
      const base = previous ? { ...previous } : {};
      base[fieldKey] = value;
      return ensureRecipeType(currentType, base);
    });
  }, [currentType]);

  const resetDraft = useCallback(() => {
    setDraftRecipeId(baselineRecipeId);
    setDraftJson(baselineJson ? deepClone(baselineJson) : null);
    setDescription(baselineDescription);
    setBanner({ tone: 'info', text: '已恢复到当前来源的初始状态。' });
  }, [baselineDescription, baselineJson, baselineRecipeId]);

  const applyRawJson = useCallback(() => {
    try {
      const parsed = JSON.parse(rawJsonText) as unknown;
      if (!isRecord(parsed)) {
        setJsonError('顶层 JSON 必须是对象。');
        return;
      }
      const ensured = ensureRecipeType(currentType, parsed);
      setDraftJson(ensured);
      setJsonError(null);
      setBanner({ tone: 'success', text: '已应用 JSON 覆盖。' });
    } catch {
      setJsonError('JSON 格式无效，请修正后再应用。');
    }
  }, [currentType, rawJsonText]);

  const handleSave = useCallback(async () => {
    if (!currentProject || !currentType || !draftJson) {
      setBanner({ tone: 'error', text: '当前没有可保存的配方草稿。' });
      return;
    }

    const normalizedRecipeId = draftRecipeId.trim() || buildDefaultRecipeId(currentType);
    const payload = ensureRecipeType(currentType, draftJson);
    if (!payload) {
      setBanner({ tone: 'error', text: '当前配方内容为空，无法保存。' });
      return;
    }

    setIsSaving(true);
    try {
      const result = await electronAPI().recipeEditsSave(currentProject.path, {
        editId: activeEditId || undefined,
        recipeId: normalizedRecipeId,
        editType: editorMode,
        originalRecipe: currentRecipe?.rawJson,
        editedRecipe: stringifyJson(payload),
        description: description.trim() || undefined,
      });

      if (!result.success || !result.data) {
        throw new Error(result.error || '保存失败');
      }

      setActiveEditId(result.data.editId);
      setDraftRecipeId(result.data.recipeId);
      setBaseline(result.data.recipeId, payload, result.data.description || '');
      setBanner({ tone: 'success', text: `已保存草稿：${result.data.recipeId}` });
      await refreshSavedEdits();
    } catch (error) {
      setBanner({
        tone: 'error',
        text: error instanceof Error ? error.message : '保存配方草稿失败。',
      });
    } finally {
      setIsSaving(false);
    }
  }, [activeEditId, currentProject, currentRecipe?.rawJson, currentType, description, draftJson, draftRecipeId, editorMode, refreshSavedEdits, setBaseline]);

  const handleExport = useCallback(async () => {
    if (!currentProject) {
      setBanner({ tone: 'error', text: '请先打开一个项目。' });
      return;
    }

    setIsExporting(true);
    try {
      const result = await electronAPI().exportKubejs(currentProject.path);
      if (!result.success || !result.data) {
        throw new Error(result.error || '导出失败');
      }

      setExportResult({
        targetPath: result.data.targetPath,
        snapshotPath: result.data.snapshotPath,
        scriptPreview: result.data.scriptPreview,
      });
      setBanner({ tone: 'success', text: `KubeJS 已导出到 ${result.data.targetPath}` });
      await refreshSavedEdits();
    } catch (error) {
      setBanner({
        tone: 'error',
        text: error instanceof Error ? error.message : '导出 KubeJS 失败。',
      });
    } finally {
      setIsExporting(false);
    }
  }, [currentProject, refreshSavedEdits]);

  const renderField = (field: RuntimeRecipeField) => {
    const value = draftJson?.[field.key];
    const label = deriveFieldLabel(field);
    const isLocked = editorMode === 'disable' || Boolean(field.spec.constant);

    if (field.spec.constant) {
      return (
        <div className={styles.readonlyValue}>
          <code>{field.spec.constant}</code>
          <span className={styles.helperText}>常量字段会随配方类型自动保持一致。</span>
        </div>
      );
    }

    switch (field.spec.type) {
      case 'string':
        return (
          <input
            className={styles.input}
            value={typeof value === 'string' ? value : String(value ?? '')}
            disabled={isLocked}
            onChange={(event) => updateDraftField(field.key, event.target.value)}
            placeholder={label}
          />
        );
      case 'integer':
      case 'float':
        return (
          <input
            className={styles.input}
            type="number"
            step={field.spec.type === 'float' ? '0.01' : '1'}
            value={typeof value === 'number' ? value : typeof field.spec.default === 'number' ? field.spec.default : ''}
            disabled={isLocked}
            onChange={(event) => updateDraftField(field.key, event.target.value === '' ? undefined : Number(event.target.value))}
            placeholder={label}
          />
        );
      case 'boolean':
        return (
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={Boolean(value)}
              disabled={isLocked}
              onChange={(event) => updateDraftField(field.key, event.target.checked)}
            />
            <span>{label}</span>
          </label>
        );
      case 'ingredient':
        return <IngredientEditor value={value} disabled={isLocked} onChange={(nextValue) => updateDraftField(field.key, nextValue)} />;
      case 'item_stack':
        return <ItemStackEditor value={value} disabled={isLocked} onChange={(nextValue) => updateDraftField(field.key, nextValue)} />;
      case 'item_tag':
        return (
          <input
            className={styles.input}
            value={getInputString(value, 'tag')}
            disabled={isLocked}
            onChange={(event) => updateDraftField(field.key, { tag: event.target.value })}
            placeholder="minecraft:logs"
          />
        );
      case 'array':
        if (field.key === 'pattern') {
          const rows = Array.isArray(value) ? value.filter((row): row is string => typeof row === 'string') : [];
          return (
            <textarea
              className={styles.textarea}
              value={rows.join('\n')}
              disabled={isLocked}
              rows={4}
              onChange={(event) =>
                updateDraftField(
                  field.key,
                  event.target.value
                    .split('\n')
                    .map((line) => line.trimEnd())
                    .filter((line) => line.length > 0)
                )
              }
              placeholder="##\n##"
            />
          );
        }

        if (field.key === 'ingredients') {
          const ingredients = Array.isArray(value) ? value : [];
          return (
            <div className={styles.arrayEditor}>
              <div className={styles.arrayList}>
                {ingredients.map((ingredient, index) => (
                  <div key={`ingredient-${index}`} className={styles.arrayItem}>
                    <IngredientEditor
                      value={ingredient}
                      disabled={isLocked}
                      onChange={(nextValue) =>
                        updateDraftField(
                          field.key,
                          ingredients.map((entry, entryIndex) => (entryIndex === index ? nextValue : entry))
                        )
                      }
                    />
                    <button
                      type="button"
                      className={styles.removeBtn}
                      disabled={isLocked}
                      onClick={() => updateDraftField(field.key, ingredients.filter((_, entryIndex) => entryIndex !== index))}
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
              <div className={styles.arrayActions}>
                <button
                  type="button"
                  className={styles.btnGhost}
                  disabled={isLocked}
                  onClick={() => updateDraftField(field.key, [...ingredients, { item: 'minecraft:air' }])}
                >
                  添加物品
                </button>
                <button
                  type="button"
                  className={styles.btnGhost}
                  disabled={isLocked}
                  onClick={() => updateDraftField(field.key, [...ingredients, { tag: 'minecraft:planks' }])}
                >
                  添加标签
                </button>
              </div>
            </div>
          );
        }

        if (field.key === 'results') {
          const results = Array.isArray(value) ? value : [];
          return (
            <div className={styles.arrayEditor}>
              <div className={styles.arrayList}>
                {results.map((result, index) => (
                  <div key={`result-${index}`} className={styles.arrayItem}>
                    <ItemStackEditor
                      value={result}
                      disabled={isLocked}
                      onChange={(nextValue) =>
                        updateDraftField(
                          field.key,
                          results.map((entry, entryIndex) => (entryIndex === index ? nextValue : entry))
                        )
                      }
                    />
                    <button
                      type="button"
                      className={styles.removeBtn}
                      disabled={isLocked}
                      onClick={() => updateDraftField(field.key, results.filter((_, entryIndex) => entryIndex !== index))}
                    >
                      删除
                    </button>
                  </div>
                ))}
              </div>
              <div className={styles.arrayActions}>
                <button
                  type="button"
                  className={styles.btnGhost}
                  disabled={isLocked}
                  onClick={() => updateDraftField(field.key, [...results, { item: 'minecraft:air', count: 1 }])}
                >
                  添加输出
                </button>
              </div>
            </div>
          );
        }

        return <JsonFieldEditor value={value ?? []} disabled={isLocked} placeholder="[]" onChange={(nextValue) => updateDraftField(field.key, nextValue)} />;
      case 'object':
        if (field.key === 'key') {
          const patternSymbols = getPatternSymbolsFromDraft(draftJson);
          const keyMap = getPatternKeyMap(value);
          if (patternSymbols.length === 0) {
            return <p className={styles.helperText}>先在上方填写 pattern，随后这里会自动展开每个符号对应的材料。</p>;
          }

          return (
            <div className={styles.patternKeyEditor}>
              {patternSymbols.map((symbol) => (
                <div key={symbol} className={styles.patternKeyRow}>
                  <span className={styles.patternKeySymbol}>{symbol}</span>
                  <IngredientEditor
                    value={keyMap[symbol]}
                    disabled={isLocked}
                    onChange={(nextValue) => updateDraftField(field.key, setPatternSymbol(keyMap, symbol, nextValue))}
                  />
                </div>
              ))}
            </div>
          );
        }

        return <JsonFieldEditor value={value ?? {}} disabled={isLocked} placeholder="{}" onChange={(nextValue) => updateDraftField(field.key, nextValue)} />;
      default:
        return <JsonFieldEditor value={value ?? {}} disabled={isLocked} onChange={(nextValue) => updateDraftField(field.key, nextValue)} />;
    }
  };

  if (!currentProject) {
    return (
      <div className={styles.container}>
        <div className={styles.emptyState}>
          <h2>请先打开一个项目</h2>
          <p>配方编辑器需要依附当前整合包项目的数据库和导出目录。</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.pageHeader}>
        <div className={styles.titleSection}>
          <h1 className={styles.title}>{t('recipeEditor.title')}</h1>
          <p className={styles.description}>
            基于配方类型元数据生成表单，并实时预览最终 JSON 与导出结果。
          </p>
        </div>
        <div className={styles.actionButtons}>
          <button className={styles.btnSecondary} onClick={resetDraft} disabled={!draftJson || isLoading}>
            重置
          </button>
          <button className={styles.btnPrimary} onClick={handleSave} disabled={isLoading || isSaving || !draftJson || !currentType}>
            {isSaving ? '保存中...' : t('recipeEditor.saveRecipe')}
          </button>
          <button className={styles.btnSecondary} onClick={handleExport} disabled={isLoading || isExporting}>
            {isExporting ? '导出中...' : t('recipeEditor.exportKubeJS')}
          </button>
        </div>
      </div>

      {banner && (
        <div className={`${styles.banner} ${styles[`banner${banner.tone}`]}`}>
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            ×
          </button>
        </div>
      )}

      <div className={styles.editorShell}>
        <aside className={styles.leftPanel}>
          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>来源与模式</h2>
            <p className={styles.panelHint}>先确定本次是新建、修改还是禁用，再进入具体字段编辑。</p>
            <div className={styles.modeButtons}>
              <button
                type="button"
                className={`${styles.modeButton} ${editorMode === 'create' ? styles.modeButtonActive : ''}`}
                onClick={() => startCreateMode(selectedTypeId || undefined)}
              >
                从类型新建
              </button>
              <button
                type="button"
                className={`${styles.modeButton} ${editorMode === 'modify' ? styles.modeButtonActive : ''}`}
                onClick={() => currentRecipe && loadRecipeSource(currentRecipe, 'modify')}
                disabled={!currentRecipe}
              >
                修改原配方
              </button>
              <button
                type="button"
                className={`${styles.modeButton} ${editorMode === 'disable' ? styles.modeButtonActive : ''}`}
                onClick={() => currentRecipe && loadRecipeSource(currentRecipe, 'disable')}
                disabled={!currentRecipe}
              >
                禁用原配方
              </button>
            </div>
            <div className={styles.metaList}>
              <div className={styles.metaRow}>
                <span>当前项目</span>
                <strong>{currentProject.name}</strong>
              </div>
              <div className={styles.metaRow}>
                <span>当前来源</span>
                <strong>{currentRecipe?.recipeId || '新建草稿'}</strong>
              </div>
              <div className={styles.metaRow}>
                <span>当前模式</span>
                <strong>{editorMode}</strong>
              </div>
            </div>
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>配方类型</h2>
            {editorMode === 'create' ? (
              <SearchableSelect
                value={selectedTypeId}
                options={recipeTypes.map((recipeType) => ({
                  value: recipeType.recipeTypeId,
                  label: recipeType.displayName,
                  description: recipeType.modName || recipeType.modId,
                }))}
                placeholder="选择配方类型"
                onChange={(value) => {
                  setSelectedTypeId(value);
                  startCreateMode(value);
                }}
              />
            ) : (
              <div className={styles.readonlyBlock}>
                <strong>{currentType?.displayName || selectedTypeId || '未识别的配方类型'}</strong>
                <span>{currentType?.description || '当前草稿来自已有配方，类型已锁定。'}</span>
              </div>
            )}
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>已保存草稿</h2>
            <p className={styles.panelHint}>草稿直接来自项目库中的 `recipe_edits`，点击即可继续编辑。</p>
            <div className={styles.savedEditList}>
              {savedEdits.length === 0 ? (
                <p className={styles.emptyHint}>还没有任何草稿。</p>
              ) : (
                savedEdits.map((edit) => (
                  <button
                    key={edit.editId}
                    type="button"
                    className={`${styles.savedEditItem} ${activeEdit?.editId === edit.editId ? styles.savedEditItemActive : ''}`}
                    onClick={() => void openSavedEdit(edit)}
                  >
                    <strong>{edit.recipeId}</strong>
                    <span>{edit.editType}</span>
                    <span>{new Date(edit.updatedAt).toLocaleString('zh-CN')}</span>
                  </button>
                ))
              )}
            </div>
          </section>
        </aside>

        <main className={styles.centerPanel}>
          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>基础信息</h2>
            <div className={styles.formGrid}>
              <label className={styles.fieldCard}>
                <span className={styles.fieldLabel}>Recipe ID</span>
                <input
                  className={styles.input}
                  value={draftRecipeId}
                  onChange={(event) => setDraftRecipeId(event.target.value)}
                  placeholder="delightify:my_recipe"
                />
              </label>
              <label className={styles.fieldCard}>
                <span className={styles.fieldLabel}>草稿说明</span>
                <input
                  className={styles.input}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="这次修改的意图、上下文或说明"
                />
              </label>
            </div>
            {editorMode === 'disable' && (
              <p className={styles.warningText}>
                当前为禁用模式。导出时只会生成 <code>event.remove(&#123; id: ... &#125;)</code>，表单内容不会生成替代配方。
              </p>
            )}
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>主要字段</h2>
            {isLoading ? (
              <p className={styles.emptyHint}>正在加载配方类型与草稿...</p>
            ) : !currentType || !draftJson ? (
              <p className={styles.emptyHint}>请选择一个配方类型或打开一个已有配方。</p>
            ) : (
              <div className={styles.formStack}>
                {primaryFields.map((field) => (
                  <div key={field.key} className={styles.fieldCard}>
                    <div className={styles.fieldHeader}>
                      <span className={styles.fieldLabel}>{deriveFieldLabel(field)}</span>
                      <span className={styles.fieldTag}>{field.spec.type}</span>
                    </div>
                    {field.spec.description && <p className={styles.fieldHint}>{field.spec.description}</p>}
                    {renderField(field)}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>高级字段</h2>
            {!currentType || advancedFields.length === 0 ? (
              <p className={styles.emptyHint}>当前配方类型没有额外的高级字段。</p>
            ) : (
              <div className={styles.formStack}>
                {advancedFields.map((field) => (
                  <div key={field.key} className={styles.fieldCard}>
                    <div className={styles.fieldHeader}>
                      <span className={styles.fieldLabel}>{deriveFieldLabel(field)}</span>
                      <span className={styles.fieldTag}>{field.spec.type}</span>
                    </div>
                    {field.spec.description && <p className={styles.fieldHint}>{field.spec.description}</p>}
                    {renderField(field)}
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>

        <aside className={styles.rightPanel}>
          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>实时槽位预览</h2>
            {!currentType ? (
              <p className={styles.emptyHint}>加载配方类型后，这里会显示标准化布局预览。</p>
            ) : (
              <div className={styles.previewLayout}>
                <div className={styles.previewSection}>
                  <div className={styles.previewSectionHeader}>
                    <strong>输入</strong>
                    <span>{currentType.layoutKind}</span>
                  </div>
                  <div className={`${styles.previewSlots} ${currentType.layoutKind === 'crafting_grid' ? styles.previewGrid : styles.previewWrap}`}>
                    {preview.inputs.length === 0 ? (
                      <p className={styles.emptyHint}>当前类型没有标准输入槽位。</p>
                    ) : (
                      preview.inputs.map((slot, index) => (
                        <PreviewSlotCard
                          key={`input-${index}`}
                          label={currentType.inputSlots[index]?.displayName || `输入 ${index + 1}`}
                          slot={slot}
                        />
                      ))
                    )}
                  </div>
                </div>

                {preview.catalysts.length > 0 && (
                  <div className={styles.previewSection}>
                    <div className={styles.previewSectionHeader}>
                      <strong>催化 / 工具</strong>
                      <span>catalyst</span>
                    </div>
                    <div className={styles.previewWrap}>
                      {preview.catalysts.map((slot, index) => (
                        <PreviewSlotCard
                          key={`catalyst-${index}`}
                          label={currentType.catalystSlots[index]?.displayName || `工具 ${index + 1}`}
                          slot={slot}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className={styles.previewSection}>
                  <div className={styles.previewSectionHeader}>
                    <strong>输出</strong>
                    <span>{currentType.outputLayoutKind}</span>
                  </div>
                  <div className={`${styles.previewSlots} ${currentType.outputLayoutKind === 'multi_output' ? styles.previewWrap : styles.previewSingle}`}>
                    {preview.outputs.length === 0 ? (
                      <p className={styles.emptyHint}>当前类型没有标准输出槽位。</p>
                    ) : (
                      preview.outputs.map((slot, index) => (
                        <PreviewSlotCard
                          key={`output-${index}`}
                          label={currentType.outputSlots[index]?.displayName || `输出 ${index + 1}`}
                          slot={slot}
                        />
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>JSON 兜底编辑</h2>
            <p className={styles.panelHint}>复杂嵌套结构可以直接在这里修改，点击“应用 JSON”后会同步回表单和预览。</p>
            <textarea
              className={styles.textarea}
              rows={18}
              value={rawJsonText}
              onChange={(event) => setRawJsonText(event.target.value)}
              placeholder="{}"
            />
            <div className={styles.jsonActions}>
              {jsonError ? <span className={styles.inlineError}>{jsonError}</span> : <span className={styles.helperText}>顶层对象会自动保持与当前 recipe type 一致。</span>}
              <button type="button" className={styles.btnGhost} onClick={applyRawJson}>
                应用 JSON
              </button>
            </div>
          </section>

          <section className={styles.panelCard}>
            <h2 className={styles.panelTitle}>导出结果</h2>
            {exportResult ? (
              <div className={styles.exportResult}>
                <div className={styles.metaRow}>
                  <span>目标文件</span>
                  <code>{exportResult.targetPath}</code>
                </div>
                {exportResult.snapshotPath && (
                  <div className={styles.metaRow}>
                    <span>快照文件</span>
                    <code>{exportResult.snapshotPath}</code>
                  </div>
                )}
                {exportResult.scriptPreview && (
                  <pre className={styles.codePreview}>{exportResult.scriptPreview}</pre>
                )}
              </div>
            ) : (
              <p className={styles.emptyHint}>保存草稿后点击顶部“导出 KubeJS”，这里会展示最新生成的脚本位置与预览。</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
