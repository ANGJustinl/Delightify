import React, { useCallback, useEffect, useState } from 'react';
import { electronAPI } from '../../ipc';
import { useProjectStore } from '../../store/projectStore';
import styles from './style.module.css';

interface TableInfo {
  name: string;
  rowCount: number;
}

interface RecipeTypeStats {
  total: number;
  byMod: Record<string, number>;
}

export default function DebugToolsPage(): React.ReactElement {
  const { currentProject } = useProjectStore();
  const [tables, setTables] = useState<TableInfo[]>([]);
  const [queryResult, setQueryResult] = useState<unknown[] | null>(null);
  const [query, setQuery] = useState('SELECT * FROM items LIMIT 10');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [recipeTypeStats, setRecipeTypeStats] = useState<RecipeTypeStats | null>(null);
  const [draftCount, setDraftCount] = useState(0);

  const loadInfo = useCallback(async () => {
    if (!currentProject) {
      setMessage('请先打开一个项目');
      setTables([]);
      setRecipeTypeStats(null);
      setDraftCount(0);
      return;
    }

    try {
      setLoading(true);
      const api = electronAPI();
      const [tablesRes, recipeTypesRes, editsRes] = await Promise.all([
        api.debugDbTables(currentProject.path),
        api.recipeTypesGetStats(),
        api.recipeEditsList(currentProject.path),
      ]);

      if (tablesRes.success) {
        setTables(tablesRes.data || []);
      }

      if (recipeTypesRes.success && recipeTypesRes.data) {
        setRecipeTypeStats(recipeTypesRes.data);
      }

      if (editsRes.success && editsRes.data) {
        setDraftCount(editsRes.data.length);
      }

      setMessage(null);
    } catch (err) {
      console.error('Failed to load debug info:', err);
      setMessage('加载失败: ' + String(err));
    } finally {
      setLoading(false);
    }
  }, [currentProject]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const executeQuery = async () => {
    if (!currentProject) {
      setMessage('请先打开一个项目');
      return;
    }

    try {
      setLoading(true);
      const api = electronAPI();
      const result = await api.debugDbQuery(currentProject.path, query);
      if (result.success) {
        setQueryResult(result.data || []);
        setMessage(null);
      } else {
        setMessage('查询失败: ' + result.error);
      }
    } catch (err) {
      setMessage('查询失败: ' + String(err));
    } finally {
      setLoading(false);
    }
  };

  const clearRecipeTypeCache = async () => {
    try {
      setLoading(true);
      const api = electronAPI();
      const result = await api.recipeTypesClearCache();
      if (!result.success) {
        throw new Error(result.error || '清理缓存失败');
      }
      await loadInfo();
      setMessage('已清理 recipe type 缓存，页面配置可重新加载。');
    } catch (err) {
      setMessage('清理缓存失败: ' + String(err));
    } finally {
      setLoading(false);
    }
  };

  const clearAll = async () => {
    if (!currentProject) {
      setMessage('请先打开一个项目');
      return;
    }

    if (!confirm('⚠️ 危险操作！\n\n确定要清空整个数据库吗？\n所有数据（模组、物品、配方）都将被删除！')) return;
    if (!confirm('再次确认：真的要清空所有数据吗？此操作不可恢复！')) return;

    try {
      setLoading(true);
      const api = electronAPI();
      const result = await api.debugClearData(currentProject.path);
      if (result.success) {
        setMessage('数据库已清空');
        setQueryResult(null);
        await loadInfo();
      } else {
        setMessage('清空失败: ' + result.error);
      }
    } catch (err) {
      setMessage('清空失败: ' + String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>数据库管理工具</h1>

      {message && (
        <div className={styles.message}>
          {message}
          <button onClick={() => setMessage(null)}>×</button>
        </div>
      )}

      <section className={styles.section}>
        <h2>当前项目</h2>
        {currentProject ? (
          <div className={styles.pathList}>
            <div className={styles.pathItem}>
              <span className={styles.pathLabel}>项目名称:</span>
              <code className={styles.pathValue}>{currentProject.name}</code>
            </div>
            <div className={styles.pathItem}>
              <span className={styles.pathLabel}>项目路径:</span>
              <code className={styles.pathValue}>{currentProject.path}</code>
            </div>
          </div>
        ) : (
          <p className={styles.warning}>请先打开一个项目</p>
        )}
      </section>

      <section className={styles.section}>
        <h2>配方类型元数据</h2>
        <div className={styles.cacheCard}>
          <div className={styles.cacheStat}>
            <span className={styles.cacheLabel}>已加载类型</span>
            <strong className={styles.cacheValue}>{recipeTypeStats?.total ?? 0}</strong>
          </div>
          <div className={styles.cacheStat}>
            <span className={styles.cacheLabel}>本项目草稿</span>
            <strong className={styles.cacheValue}>{draftCount}</strong>
          </div>
        </div>
        <div className={styles.tableGrid}>
          {recipeTypeStats ? (
            Object.entries(recipeTypeStats.byMod).map(([modId, count]) => (
              <div key={modId} className={styles.tableCard}>
                <span className={styles.tableName}>{modId}</span>
                <span className={styles.tableCount}>{count} 类型</span>
              </div>
            ))
          ) : (
            <p className={styles.warning}>暂无 recipe type 统计信息</p>
          )}
        </div>
        <div className={styles.queryBox}>
          <button className={styles.queryBtn} onClick={clearRecipeTypeCache} disabled={loading}>
            清缓存并刷新
          </button>
        </div>
      </section>

      <section className={styles.section}>
        <h2>数据表统计</h2>
        <div className={styles.tableGrid}>
          {tables.map((table) => (
            <div key={table.name} className={styles.tableCard}>
              <span className={styles.tableName}>{table.name}</span>
              <span className={styles.tableCount}>{table.rowCount} 行</span>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2>SQL 查询工具</h2>
        <div className={styles.queryBox}>
          <textarea
            className={styles.queryInput}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={3}
            placeholder="输入 SELECT 查询..."
          />
          <button className={styles.queryBtn} onClick={executeQuery} disabled={loading}>
            执行查询
          </button>
        </div>

        {queryResult && (
          <div className={styles.resultBox}>
            <h3>查询结果 ({queryResult.length} 行)</h3>
            <pre className={styles.resultPre}>{JSON.stringify(queryResult, null, 2)}</pre>
          </div>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.dangerTitle}>⚠️ 危险操作</h2>
        <div className={styles.dangerZone}>
          <button className={styles.clearBtn} onClick={clearAll} disabled={loading}>
            🗑️ 清空整个数据库
          </button>
          <p className={styles.warning}>此操作将删除所有数据，包括模组、物品、配方、草稿和导出记录。</p>
        </div>
      </section>

      <button className={styles.refreshBtn} onClick={() => void loadInfo()} disabled={loading}>
        {loading ? '加载中...' : '🔄 刷新信息'}
      </button>
    </div>
  );
}
