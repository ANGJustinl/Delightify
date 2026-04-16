# Delightify 项目计划（开发路线 / Roadmap）

> 本文档用于指导 Delightify 的阶段性开发与迭代节奏。目标是让我们每次推进都有明确的"范围、验收标准、交付物与风险控制"。  
> 当前日期：2026-03-15

---

## 0. 项目目标与边界

### 0.1 产品目标（一句话）
为整合包开发者提供一个"本地化、可视化、可审计"的 Minecraft 魔改工作台：创建项目 → 导入 `delightify-exporter/export.sqlite` 到项目私有 `project.db` → 可视化浏览/编辑配方 → 导出为 KubeJS（Datapack 后置，LLM 仅作为可选辅助，不替代人工裁决）。

### 0.2 关键设计原则（必须长期坚持）
1. **本地优先**：默认不依赖云端，数据与实例在本地闭环。
2. **三层路径分离（PCL2CE 风格）**：应用数据（userData）/ 项目数据（.delightify）/ 整合包文件（kubejs/mods/config）。
3. **global 推荐 + project 覆盖**：跨项目可复用的知识放 `global.db`，项目裁决放 `project.db`。
4. **可解释与可审计**：任何自动建议（规则或 LLM）都要能追溯来源、版本与理由。
5. **可扩展的配方类型元数据**：`config/recipe_types` 可编辑、可扩展，优先做到"新增 JSON 就能支持新机器/新类型"。

### 0.3 非目标（至少 v0.x 不做）
- 纯云端 SaaS 模式（可作为未来选项）
- 运行时反射读取 Forge/Fabric 注册表（不引入 JVM）
- 一开始就支持所有魔改类型（附魔/战利品表/进度等先放后面）

---

## 1. 里程碑总览（Milestones）

> 建议采用"可运行的薄切片"策略：每个里程碑都能让用户完成一个端到端闭环，即使功能不全也要能跑通。

- **✅ M0：工程骨架与约束落地（v0.1）** - 已完成
- **✅ M1：项目私有数据库与数据导入闭环（v0.2）** - 已完成
- **✅ M2：物品浏览器（可用级）+ 材质渲染（v0.3）** - 已完成
- **🚧 M3：配方浏览器 + 配方类型元数据（v0.4）** - 进行中（基础框架完成）
- **M4：可视化配方编辑 + 导出（v0.5）**
- **M5：语义关系系统（global 推荐 / project 覆盖）+ 转换辅助（v0.6）**
- **M6：（可选）LLM 批量迁移工作流（v0.7）**
- **M7：打包分发与稳定性（v0.8）**

---

## 2. M0：工程骨架与约束落地（v0.1）✅ 已完成

### 2.1 目标
把项目"跑起来"，形成可长期演进的工程边界与开发体验。

### 2.2 范围
- Monorepo：`packages/shared` / `packages/main` / `packages/renderer`
- Electron 主进程与 preload（安全 IPC）
- 基础 IPC 通道框架（空实现也可以）
- 基础配置读取（config/ 目录可加载）
- CI：Typecheck + build（至少确保 PR 不破）

### 2.3 交付物
- 可启动桌面窗口（renderer 显示一个简单页面）
- main 进程与 renderer 进程可通过 IPC 通信（最小 demo）
- 约定：IPC 命名、错误格式、日志规范

### 2.4 验收标准 ✅
- `pnpm install && pnpm dev` 一条命令能跑
- CI 在 PR 上能通过（至少包含 typecheck / lint / build）

---

## 3. M1：全局知识库与 JAR 导入闭环（v0.2）✅ 已完成

### 3.1 目标
用户能够导入一个模组 JAR，并在 `global.db` 里看到结构化数据（哪怕覆盖率不完美）。

### 3.2 已完成范围
- ✅ `global.db` 初始化与迁移（Drizzle）
- ✅ JAR 解压读取（zip-reader）
- ✅ 三策略提取：lang / tags / recipes
- ✅ textures 落盘缓存 + DB 元信息
- ✅ 导入进度通过 IPC 推送到 UI（进度条）
- ✅ 内置配方类型初始化
- ✅ 模组删除功能（级联删除关联数据）

### 3.3 关键决策（已拍板）
- ✅ **textures 存储策略**：落盘缓存 + DB 元信息
  - 实际 PNG 文件存储在 `userData/cache/textures/`
  - 数据库只存储元信息（cache_name, file_hash, width, height）
  - 优势：加快迭代、减少 DB 膨胀、便于调试

### 3.4 验收标准 ✅
- ✅ 导入任意一个常见模组 JAR（例如 Farmers Delight）不会崩溃
- ✅ `mods/items/recipes/translations/tags/textures` 数据写入并持久化
- ✅ UI 能看到"导入中/完成/失败"的状态与错误信息
- ✅ 支持增量导入（重复导入同一模组会更新数据）

### 3.5 技术实现要点
- **数据库**：libsql + Drizzle ORM，支持所有核心表的 CRUD
- **JAR 解析**：纯 Node.js 实现，无需 JVM
  - Lang 解析：从 `assets/{modid}/lang/*.json` 提取物品名称
  - Tag 解析：从 `data/{modid}/tags/items/*.json` 提取标签关联
  - Recipe 解析：支持原版及模组自定义配方类型
  - Texture 提取：使用 jimp 处理 PNG 文件
- **IPC 通信**：完整的进度回调机制，支持取消操作
- **数据完整性**：外键约束 + 级联删除

---

## 4. M2：物品浏览器（可用级）+ 材质渲染（v0.3）✅ 已完成

### 4.1 目标
"找物品"变得比翻文档快：搜索、筛选、图标展示。

### 4.2 已完成范围
- ✅ Items 查询 IPC 完善（分页 / 搜索 / 多维度筛选）
- ✅ 新增 IPC：ITEMS_GET_ALL_TAGS、ITEMS_GET_CATEGORIES、ITEMS_GET_DETAIL
- ✅ ItemIcon 组件（支持 16x16~48x48 渲染，像素完美）
- ✅ ItemCard 组件（物品信息卡片，分类标签展示）
- ✅ ItemBrowser 页面完整实现：
  - 搜索框（支持按名称/ID搜索）
  - 分类筛选（food/tool/weapon/armor/block/material/misc）
  - 模组筛选（动态加载已导入模组）
  - 标签筛选（动态加载所有标签）
  - 分页组件（智能页码显示）
  - 物品网格展示
  - 选中物品详情面板

### 4.3 验收标准 ✅
- ✅ 输入关键字秒级返回（数据库 like 查询）
- ✅ 点击物品显示图标与基本信息
- ✅ 材质读取失败有 fallback（彩色首字母图标）
- ✅ 支持多维度组合筛选
- ✅ 响应式网格布局

### 4.4 技术实现要点
- **前端组件化**：ItemIcon + ItemCard 可复用组件
- **状态管理**：React hooks 管理筛选状态和分页
- **性能优化**：分页加载，每页 24 个物品
- **UI/UX**：加载动画、空状态、错误提示、深色模式适配

---

## 5. M3：配方浏览器 + 配方类型元数据（v0.4）🚧 进行中

### 5.1 目标
用户能基于配方类型元数据浏览配方，并从物品浏览器无缝跳转到相关配方。

### 5.2 已完成
- ✅ 配方类型类型定义（`RecipeTypeMetadata`, `FieldSpec`, `SlotSpec`）
- ✅ 配方类型配置加载服务（支持 builtin + custom）
- ✅ 配方类型 IPC 接口（获取所有/单个/按模组/统计信息）
- ✅ 配方浏览器页面框架（搜索、类型筛选、列表展示）
- ✅ 数据库连接优化（缓存 + 延迟关闭，解决 "client is closed" 问题）

### 5.3 当前收口项
- [x] loader -> IPC -> preload -> renderer 的统一 recipe type 配置链
- [x] 基于 template + field_specs 派生 layoutKind / inputSlots / outputSlots / catalystSlots
- [x] RecipeBrowser 使用 metadata 显示类型名、图标和布局信息
- [x] ItemBrowser 跳转“相关配方”，支持 input / output / both
- [x] DebugTools 提供 recipe type cache 清理与统计信息
- [ ] Electron 内手工冒烟回归

### 5.4 验收标准
- 能看到某个物品相关配方（输入/输出/both）
- 配方类型筛选、详情和卡片信息来自 metadata，而不是 `type_id` 猜测
- 配方类型 JSON 修改后可通过“清缓存并刷新”重新加载

---

## 6. M4：可视化配方编辑 + 导出（v0.5）

### 6.1 目标
实现"从 UI 编辑草稿 → 保存到 recipe_edits → 导出 KubeJS 脚本"的闭环，并确保所有已配置 recipe type 都能进入统一编辑器。

### 6.2 范围
- RecipeEditor：三段式布局，支持 create / modify / disable
- 表单编辑：已知字段类型走通用组件，复杂结构走 JSON 兜底
- 实时预览：统一走 metadata 派生的布局 schema
- Export：优先 KubeJS，目标文件为 `<modpack>/kubejs/server_scripts/delightify/generated_recipes.js`
- Snapshots：导出前快照到 `<modpack>/.delightify/exports/<timestamp>/`

### 6.3 验收标准
- 编辑一条配方后能保存到 `recipe_edits` 并再次打开继续编辑
- `modify` / `disable` 导出时先生成 `event.remove({ id })`
- 同一脚本多次导出会保留上一版快照

---

## 7. M5：语义关系系统（overlay）+ 转换辅助（v0.6）

### 7.1 目标
把"推荐"与"裁决"分离：global 提供候选，project 保存用户最终选择，形成可复用的知识沉淀。

### 7.2 范围
- `global.db` 与 `project.db` 的语义关系表（或至少一张通用表）
- 合并规则：project > global；project 可显式屏蔽 global
- UI：在需要选择/映射的场景展示候选与置信度，并允许"确认/拒绝/编辑"

### 7.3 验收标准
- 对同一关系：global 中存在推荐，project 确认后以后默认用 project
- 切换项目不会污染别的项目裁决，但能复用 global 推荐

---

## 8. M6：LLM 批量迁移工作流（可选）（v0.7）

### 8.1 目标
LLM 帮你"省时间"，但你永远有最终控制权（审阅工作流）。

### 8.2 范围
- llm:convert：批量输入 → 流式进度 → 产出候选建议
- 置信度阈值：低于阈值必须人工审阅
- 所有输出都通过 M5 的语义关系系统落到 project（形成裁决）

### 8.3 验收标准
- 同一批任务可暂停/取消/重试
- LLM 失败不影响本地核心功能（可完全关闭 LLM）

---

## 9. M7：打包分发与稳定性（v0.8）

### 9.1 目标
真正给用户用：安装简单、数据不丢、崩溃可定位。

### 9.2 范围
- 自动更新策略（可选）
- 日志与诊断包（导出 logs/db schema/version）
- 数据迁移策略（DB schema version）
- 性能：导入/查询的基本优化

### 9.3 验收标准
- Windows（优先）可稳定安装运行
- 典型数据量下不会卡死（至少不阻塞 UI）

---

## 10. 迭代节奏与任务拆分方式（我们怎么"逐步推进"）

### 10.1 每轮迭代建议
- 迭代周期：3~7 天（按你的节奏）
- 每次只做一个"可验收闭环"
- 每次迭代产出：
  1) 变更列表（PR）
  2) 验收清单（勾选）
  3) 风险/未决项

### 10.2 下一步
建议从这三件事继续推进：
1. Electron 手工冒烟回归，验证浏览器、编辑器、导出链路
2. 完善 KubeJS serializer 的更多 recipe type 专用 builder
3. 继续收口 README / 项目结构文档中的旧 `JAR + global.db` 叙事

---

## 11. 风险清单（提前标红）

- **纹理存储策略**：存 DB 会让 global.db 迅速膨胀；落盘缓存要处理失效与清理。
- **跨模组配方引用**：recipe 扫描会出现别的 modId 的 item；需要允许 items 表存在"外部引用占位"或延迟补全。
- **配方类型爆炸**：早期不要追求覆盖所有格式；优先做元数据驱动与可扩展机制。
- **LLM 不确定性**：必须把 LLM 产出当"候选"，所有落库必须可追溯、可撤销。

---

*最后更新：2026-04-16 - v0.4 收口与 v0.5 起步计划同步完成*
