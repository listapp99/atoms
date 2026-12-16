# Prompt-to-App 工作台｜系统设计说明书（SAD）

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 阶段 | 架构设计（承接 PRD v1.0） |
| 角色 | 架构设计智能体 |
| 本轮产出 | 系统架构、模块划分、前端三栏布局、持久化设计、编排流程、沙箱方案、扩展设计、风险清单 |
| 本轮不做 | 任何业务实现代码、页面开发、建表执行 |

---

## 一、整体系统架构

### 1.1 架构总览（文字版）

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  浏览器（单页应用 · React + Vite · 语义化设计令牌）                            │
│                                                                              │
│  ┌────────────────┬──────────────────┬────────────────────────────────────┐  │
│  │ ①需求对话区     │ ②编排执行面板     │ ③预览 / 代码面板                    │  │
│  │ Requirement    │ Agent Run         │ Preview & Code                      │  │
│  │ Composer       │ Timeline          │                                     │  │
│  │ · 输入/示例     │ · 5 阶段状态      │ · sandbox iframe (srcdoc)            │  │
│  │ · 迭代指令      │ · 阶段摘要        │ · 视口切换/刷新/全屏                  │  │
│  │ · 版本切换      │ · 失败原因 + 重试  │ · 代码视图（只读/复制/下载）           │  │
│  └────────────────┴──────────────────┴────────────────────────────────────┘  │
│         │ 状态机: useStudioSession（单一会话 store，轮询 + 恢复）              │
│         │ visitor_id（localStorage，首次生成）                                 │
└─────────┼────────────────────────────────────────────────────────────────────┘
          │  HTTPS · client.apiCall.invoke({ url: '/api/v1/studio/*' })
          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  FuncSea 后端（Atoms Cloud · FastAPI · 单进程应用层）                          │
│                                                                              │
│  routers/studio.py          薄路由层：参数校验、访客作用域校验、HTTP 语义        │
│         │                                                                    │
│  services/studio/                                                             │
│   ├─ orchestrator.py        编排状态机：阶段推进 + 阶段落库                     │
│   ├─ planner.py             阶段 1–3：需求理解 → 功能拆解 → 结构规划（结构化 JSON）│
│   ├─ codegen.py             阶段 4：单文件 HTML 生成（大 token 输出）            │
│   ├─ validator.py           阶段 5：产物校验 + 一次修复                          │
│   ├─ templates.py           模板注册表（扩展点）                                │
│   └─ promptkit.py           提示词装配（系统提示 + 模板 + 修复指令）             │
│                                                                              │
│  aihub（AIHubService.gentxt）  模型：claude-opus-4.6 / deepseek-v4-pro 兜底     │
└─────────┬────────────────────────────────────────────────────────────────────┘
          │ SQLAlchemy AsyncSession
          ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│  PostgreSQL（FuncSea 托管 · db_mode=single）                                   │
│   studio_requirements   一次构建意图（需求原文 + 访客）                        │
│   studio_generations    一条版本（状态/阶段/计划/代码/错误）                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 关键架构决策

| # | 决策 | 选择 | 备选 | 取舍理由 |
|---|---|---|---|---|
| D1 | 产物形态 | 单文件 HTML（内联 CSS/JS） | React 多文件 + 构建 | 单文件可零构建直接 `srcdoc` 运行，失败面最小；多文件需沙箱内构建服务，超出 Demo 边界 |
| D2 | 进度呈现 | 同步生成 + 阶段逐步落库 + 前端轮询 | WebSocket / SSE 流式 | FastAPI 单进程 + Lambda 类环境长连接不稳定；轮询可跨刷新恢复，实现成本低 |
| D3 | 生成调用粒度 | 2 次模型调用（规划 JSON → 代码 HTML） | 1 次调用产出全部 | 规划结果可校验、可复用为阶段摘要、可单独重试；代码调用只聚焦 HTML |
| D4 | 校验位置 | 后端（结构 + 语法 + 必需节点） | 仅在浏览器 | 校验结果要持久化为状态与错误原因，必须服务端权威 |
| D5 | 身份 | 匿名 visitor_id（UUID v4）+ 服务端作用域过滤 | 登录体系 | PRD 明确无账号；用不可猜测随机 ID 近似 bearer token |
| D6 | 数据访问路径 | 自定义 `/api/v1/studio/*` 路由 | `client.entities.*` | entities 绑定登录用户，本项目无登录，无法承载匿名作用域 |
| D7 | 进度写入 | 每阶段 `commit()` 后继续 AI 调用 | 全程一个事务 | 避免长事务横跨 AI 调用，且阶段状态可被轮询读到 |
| D8 | 表名 | `studio_*` 前缀 | 通用名 | db_mode=single 共用库，前缀避免命名冲突 |

### 1.3 模块划分

**前端模块**

| 模块 | 职责 | 依赖 |
|---|---|---|
| `AppShell` | 顶栏（标记/新建/历史）、三栏骨架、响应式断点切换 | — |
| `RequirementComposer` | 需求输入、示例 chips、输入校验、提交/迭代指令 | session store |
| `AgentTimeline` | 5 阶段时间线、状态图标、阶段摘要、失败原因与重试 | session store |
| `PreviewStage` | iframe srcdoc 渲染、视口切换、刷新、全屏、加载/空/错误态 | 生成记录 |
| `CodePanel` | 代码只读视图、行数、复制、下载 | 生成记录 |
| `HistoryDrawer` | 记录列表、状态徽标、分页、删除、复用重新生成 | api 层 |
| `useStudioSession` | 会话状态机：idle → submitting → running → ready/failed；轮询与恢复 | api 层 |
| `lib/studioApi` | 统一 `client.apiCall.invoke` 封装、visitor_id 注入、错误规整 | web-sdk |

**后端模块**

| 模块 | 职责 |
|---|---|
| `routers/studio` | 5 个端点；校验 visitor_id 格式与归属；统一错误码 |
| `services/studio/orchestrator` | 编排主流程、阶段推进与落库、失败归因、超时预算 |
| `services/studio/planner` | 结构化规划（JSON）：应用名、功能点、区块、数据字段、主交互 |
| `services/studio/codegen` | 依据规划 + 模板骨架生成单文件 HTML |
| `services/studio/validator` | HTML 结构校验、脚本语法、必需节点、外链根除；失败触发一次修复 |
| `services/studio/templates` | 模板注册表（扩展点，见第六章） |
| `services/studio/promptkit` | 系统提示、设计约束、模板注入、修复提示 |

---

## 二、前端页面布局（Atoms 式三栏）

### 2.1 桌面（≥1440px）

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ [◈ 标记] Prompt Studio        │ 当前应用标题 ▾        │  历史   + 新建          │  56px
├───────────────────┬─────────────────────┬─────────────────────────────────────┤
│ ① 需求对话区       │ ② 智能体执行面板     │ ③ 预览 / 代码                       │
│ 360px 固定         │ 320px 固定           │ flex:1（最小 640px）                 │
│                   │                     │                                     │
│ ┌───────────────┐ │ ┌─────────────────┐ │ ┌─────────────────────────────────┐ │
│ │ 需求气泡(用户)  │ │ │ ● 理解需求  ✓    │ │ │ 桌面 390   ⟳    ⤢   </> 代码    │ │
│ │ 迭代气泡(用户)  │ │ │   识别 3 项功能  │ │ ├─────────────────────────────────┤ │
│ ├───────────────┤ │ ├─────────────────┤ │ │                                 │ │
│ │ 助手摘要        │ │ │ ● 拆解功能  ✓    │ │ │      iframe (sandbox)           │ │
│ │ "已生成记账工具" │ │ │   记账/统计/汇总 │ │ │      生成的应用运行区            │ │
│ ├───────────────┤ │ ├─────────────────┤ │ │                                 │ │
│ │ 版本 v3 ▾  v2 v1│ │ │ ◐ 生成代码  …    │ │ │                                 │ │
│ ├───────────────┤ │ ├─────────────────┤ │ └─────────────────────────────────┘ │
│ │ [输入需求……]   │ │ │ ○ 自检运行       │ │  状态条：v3 · 12.4s · 1 次自检通过   │ │
│ │ 示例: 记账 ▸   │ │ └─────────────────┘ │                                     │ │
│ │        [生成]  │ │                     │                                     │ │
│ └───────────────┘ │                     │                                     │ │
└───────────────────┴─────────────────────┴─────────────────────────────────────┘
```

- 三栏各自独立滚动，顶栏固定；左栏底部输入器固定在视口底部（sticky）。
- 中栏是"过程可信度"的承载体：时间线常驻，完成后折叠为摘要条，不消失。
- 右栏是"结果可信度"的承载体：预览为默认视图，代码为次级视图，切换不改变预览状态。

### 2.2 中等桌面（1024–1440px）

- 左栏 320px，中栏收窄为 264px 或折叠为顶部横向步骤条（5 个圆点 + 当前摘要）。
- 右栏保持最小 560px；预览工具条图标化但保留可访问名称。

### 2.3 窄屏（<1024px）

- 单列堆叠：顶栏 → 阶段条（横向可滑）→ 预览区（可折叠，默认展开）→ 对话/输入区。
- 代码视图与历史以全屏抽屉形式覆盖，关闭后回到原滚动位置。
- 输入器保持在底部安全区上方，键盘弹出时不遮挡提交按钮。

### 2.4 视觉与状态约束

- 全部使用语义化令牌（`bg-background` / `text-foreground` / `border-border` / `bg-accent` 等），不写死颜色值。
- 强调色仅用于：当前阶段指示、主提交按钮、失败状态徽标、focus ring。其余保持墨色/中性。
- 三种区域表面：画布（背景）、卡片（生成记录/代码容器）、深色反转（预览工具条或空态引导），避免满屏同质卡片。
- 关键状态：空态（引导 + 示例）、加载（时间线 + 骨架）、成功（预览 + 摘要）、失败（原因 + 重试）、中断（可恢复提示）。

---

## 三、数据持久化方案

### 3.1 选型

| 选项 | 结论 | 理由 |
|---|---|---|
| 浏览器 localStorage / IndexedDB | 仅存 `visitor_id` 与会话偏好 | 单机持久化无法满足"记录持久保存 + 链接可访问"，且换设备/清缓存即丢 |
| FuncSea PostgreSQL（选用） | 主存储 | 平台托管、无需自建、支持异步访问与作用域过滤 |
| 对象存储 OSS | 本期不使用 | 代码文本字段足够；仅在后续引入导出包/截图时启用 |

### 3.2 数据模型

**studio_requirements（一次构建意图）**

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer (pk) | 主键 |
| visitor_id | string(64), indexed | 匿名访客标识 |
| title | string(120) | 由初次需求提炼的应用名 |
| prompt | text | 首次需求原文（迭代不覆盖） |
| latest_generation_id | integer, nullable | 当前展示版本（冗余指针，便于列表页一次读出） |
| created_at / updated_at | managed | 平台托管 |

**studio_generations（一个生成版本）**

| 字段 | 类型 | 说明 |
|---|---|---|
| id | integer (pk) | 主键 |
| requirement_id | integer, indexed | 归属意图 |
| visitor_id | string(64), indexed | 冗余作用域字段，防越权读取 |
| version | integer | 同意图内自增（1,2,3…） |
| status | string(24) | `queued` / `running` / `completed` / `failed` / `cancelled` / `interrupted` |
| stage | string(24) | `understand` / `plan` / `compose` / `generate` / `validate` |
| stage_index | integer | 0–4，驱动时间线 |
| request_prompt | text | 本次实际提交内容（迭代时为追加指令） |
| plan_json | text | 规划结果（应用名/功能/区块/字段/主交互），用于阶段摘要 |
| code | text | 最终单文件 HTML |
| code_lines | integer | 行数（代码面板统计） |
| checks_json | text | 自检结果（通过项/修复次数） |
| model | string(48) | 实际使用的模型 |
| error_code | string(32), nullable | `timeout` / `invalid_output` / `model_error` / `too_large` |
| error_message | string(300), nullable | 面向用户的原因文案 |
| duration_ms | integer | 生成耗时 |
| created_at / updated_at | managed | 平台托管 |

**关系**：`requirements 1 ── n generations`；列表页取 requirement + 其 `latest_generation_id` 对应记录的状态摘要；详情页取全量版本。

### 3.3 匿名身份与作用域

1. 首次进入前端生成 `visitor_id = crypto.randomUUID()`，写入 localStorage（key：`studio.visitor`）。
2. 所有 `/api/v1/studio/*` 请求在 body 中携带 `visitor_id`；后端用正则校验（UUID 形态），非法直接 400。
3. 所有读写以 `WHERE visitor_id = :vid` 收口；更新/删除前先按 `(id, visitor_id)` 定位，命中不到返回 404（不区分"不存在"与"无权"，避免探测）。
4. 该 ID 等价于 bearer token：不进入 URL query（避免日志留痕），只走请求体；不在响应中回传其他访客数据。

### 3.4 一致性与生命周期

- 每次阶段推进：`UPDATE ... SET stage, status` → `commit()` → 继续 AI 调用（不跨慢调用持有事务）。
- 生成完成：写入 `code`、`checks_json`、`duration_ms`、`status=completed`，同事务更新 `requirements.latest_generation_id`。
- 中断判定：`status=running` 且 `updated_at` 超过 150s 未变化，读取时惰性改写为 `interrupted`（无需后台定时任务）。
- 保留策略：不自动清理，用户可删除单条意图（级联删除其版本）。
- 建表约束：FuncSea 仅支持新建表与可空列追加，故本期字段一次定义到位，后续扩展走新增列。

---

## 四、智能体编排流程

### 4.1 流程总览

```
接收需求
  │ 校验：长度 ≥ 8 字、非纯符号；携带 visitor_id / requirement_id(迭代时)
  ▼
建档：requirement(新建或复用) + generation(status=queued, stage=understand)
  │ ★ commit → 前端立即拿到 generation_id 开始轮询
  ▼
① 理解需求 ── planner.ai_understand(prompt, 模板候选)
  │   产出：app_name、app_type、audience、core_objects[]
  │   落库：plan_json(部分)、stage=understand ✓
  ▼
② 拆解任务 ── planner.ai_features()
  │   产出：features[3..6]（每项 name + behavior + 优先级）
  │   约束：只保留需求显式要求或不可缺的依赖能力，不扩张范围
  │   落库：stage=plan ✓
  ▼
③ 规划结构 ── planner.ai_structure()（+ templates.match）
  │   产出：layout_blocks[]、data_fields[]、primary_interaction、template_id
  │   落库：plan_json 完整、stage=compose ✓
  ▼
④ 生成代码 ── codegen.build_html(plan, template_scaffold)
  │   产出：单文件 HTML（内联 style/script）
  │   硬约束：无外链资源、无网络请求、无 alert 外依赖、中文文案、语义化标签
  │   落库：code 写入、stage=generate ✓
  ▼
⑤ 自检运行 ── validator.check(code)
  │   检查：HTML 可解析 / 脚本无语法错误 / 存在标题与主区块 /
  │         至少 1 个交互绑定 / 无 http(s) 外链 / 体积 ≤ 256KB
  │   失败 → 一次定向 repair（携带失败项），仍失败 → status=failed
  │   落库：checks_json、stage=validate ✓、status=completed
  ▼
预览渲染（前端 srcdoc 注入 iframe）
```

### 4.2 阶段状态机

```
queued ──▶ running(stage: understand → plan → compose → generate → validate) ──▶ completed
                    │                                   │
                    └────────────── failed ◀─────────────┘（超时 / 模型错误 / 产物不合法）
running ──(150s 无更新，读取时惰性判定)──▶ interrupted ──(用户重试)──▶ 新 generation
running ──(用户主动停止)──▶ cancelled
```

- 前端时间线只读 `status + stage_index`，不自行推断"假进度"；每阶段展示后端返回的真实摘要文本。
- 轮询：`GET /api/v1/studio/generations/{id}` 每 1200ms；连续 3 次失败退避到 3000ms；终态即停。
- 迭代：`POST /api/v1/studio/generations` 携带 `requirement_id + instruction`，新版本 `version+1`，规划阶段会附带上一版 `plan_json` 与代码摘要作为上下文。

### 4.3 异常与预算

| 项 | 设定 |
|---|---|
| 单次生成总预算 | 120s（超出则该 generation 标记 `failed/timeout`） |
| 规划调用预算 | 25s，1 次重试（JSON 修复） |
| 代码调用预算 | 85s，输出上限按 ~16k tokens 设定 |
| 修复调用预算 | 20s，仅 1 次 |
| 结构化输出校验 | 提取 JSON → 根类型 → 必填字段 → 数组长度 → 元素字段，失败触发一次修复，仍失败明确报错（不允许静默成功） |
| 空响应 | 视为失败，绝不落 `completed` |

### 4.4 接口契约

| 方法 | 路径 | 请求 | 响应 |
|---|---|---|---|
| POST | `/api/v1/studio/generations` | `{visitor_id, prompt, requirement_id?, instruction?}` | `{requirement_id, generation_id, version}`，立即返回，随后轮询 |
| GET | `/api/v1/studio/generations/{id}` | body/头带 `visitor_id` | `{id, status, stage, stage_index, plan, code, checks, error, duration_ms, version}` |
| GET | `/api/v1/studio/requirements` | `visitor_id, limit, offset` | `{items:[{id,title,prompt,status,version,updated_at}], total}` |
| GET | `/api/v1/studio/requirements/{id}` | `visitor_id` | `{requirement, generations:[摘要...]}` |
| DELETE | `/api/v1/studio/requirements/{id}` | `visitor_id` | `{ok:true}` |

> 约定：POST 生成必须在本轮请求内完成（承载 600s 前端超时），但**阶段状态已逐段落库**，因此前端在中途刷新也能读到真实进度；不支持"提交后立刻返回、后台继续生成"，因为平台函数无稳定常驻后台任务。

---

## 五、沙箱预览方案

### 5.1 隔离手段

| 层 | 措施 |
|---|---|
| 容器 | `<iframe srcdoc={html} sandbox="allow-scripts allow-forms allow-modals" referrerpolicy="no-referrer">` |
| 同源 | **不授予** `allow-same-origin` → 生成代码视为独立不透明源，无法读取父页 DOM、Cookie、localStorage，也无法通过 `window.parent` 逃逸 |
| 顶层导航 | **不授予** `allow-top-navigation` / `allow-popups` → 无法劫持整页或弹窗 |
| 网络 | 生成产物禁止外链；注入 `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:">` 二次收口 |
| 外链扫描 | 后端 validator 拒绝含 `http://`、`https://`、`src="//` 的产物（允许 `data:`），命中即修复或失败 |
| 通信 | 父页只监听 `message` 事件，`event.source === iframe.contentWindow` 校验，且只接受 `{type:'studio:resize', height:int}` 白名单消息；不执行任何来自子帧的字符串 |
| 资源 | 不向生成产物传递任何 token / visitor_id / 应用配置；srcdoc 内不含敏感变量 |
| 存储 | 若生成代码使用 localStorage，作用于不透明源，与主站隔离（现代浏览器下访问会抛错，需在提示词中禁止使用本地存储，改用内存变量） |

### 5.2 渲染与交互细节

- 注入 srcdoc 前对 `</script>` 等破坏性序列做安全转义，保证文档不被提前闭合。
- 视口切换：桌面 1280×800、移动 390×844，用 CSS 缩放包裹层实现（`transform: scale`），避免 iframe 内部 reflow 抖动。
- 刷新：重设 `srcdoc`（可加 `key` 递增）以清空应用内存状态。
- 全屏：容器进入 `requestFullscreen`，`Esc` 退出；全屏内保留退出按钮并可键盘聚焦。
- 高度：iframe 固定撑满容器高度，内部滚动；不依赖子帧上报高度（避免抖动），高度消息仅作为可选增强。
- 失败兜底：若 srcdoc 渲染出现空白（脚本异常），展示"应用运行出错"覆盖层 + 代码视图入口，不静默白屏。

---

## 六、扩展设计：新增代码生成模板

### 6.1 设计目标

新增一类应用形态（如"数据看板""预约表单""小游戏"）时，只增加一份模板配置，**不改前端、不改路由、不改状态机**。

### 6.2 模板注册表结构

`services/studio/templates.py` 内维护纯数据注册表，每项包含：

| 字段 | 说明 |
|---|---|
| `id` | 模板标识（`ledger` / `kanban` / `booking` / `quiz` / `generic`） |
| `label` | 展示名（用于阶段摘要与历史标签） |
| `triggers` | 关键词/正则列表，用于快速匹配（记账、支出、预算…） |
| `scaffold` | 骨架片段：区块顺序、语义标签、id 约定 |
| `data_hint` | 建议数据字段与状态形状（如 `items[{id,title,amount,category,date}]`） |
| `interaction_hint` | 必备交互说明（新增/删除/筛选/汇总） |
| `design_hint` | 版式与密度建议（非颜色硬编码，交由模型按令牌生成） |
| `sample_prompt` | 对应的示例需求文本（同时供前端示例 chips 使用） |

匹配顺序：显式 `template_id`（用户/前端指定）→ `triggers` 命中 → `generic` 兜底。多个命中取最长匹配。

### 6.3 新增一个模板的操作清单

1. 在注册表中追加一条配置（含 scaffold / data_hint / interaction_hint / sample_prompt）。
2. 在 `promptkit` 的模板注入段确认占位符（骨架 + 字段 + 交互）可被填充，无需改代码路径。
3. 增加 1 条验收样例：用 `sample_prompt` 生成一次，检查 validator 的"必需节点"断言是否覆盖该模板主交互。
4. 若模板需要额外校验（如游戏需 canvas），在 `validator` 的检查清单中登记该模板专属规则。
5. 回归：`generic` 兜底路径不受影响；历史记录中的旧 `version` 仍按原 `template_id` 展示。

### 6.4 提示词版本化

`plan_json` 与 `checks_json` 中记录 `prompt_version`；模板或系统提示调整后新生成记录携带新版本号，便于对比生成质量而不影响历史数据。

---

## 七、风险清单与应对

| # | 风险 | 影响 | 概率 | 应对 |
|---|---|---|---|---|
| R1 | 两次模型调用超出函数执行时限 | 生成中断、用户等待失败 | 中 | 分阶段预算（25s+85s+20s）；代码调用单次直出、不做多轮对话；超时明确标记 `timeout` 并给出重试；必要时降级为单次调用（规划内联进代码提示） |
| R2 | 代码输出被 token 上限截断，产生半截 HTML | 预览白屏 | 中 | 输出上限与"精简实现"指令（限制区块数与交互数）；validator 检测未闭合标签即判失败；失败重试一次并提示"需求过于复杂，可简化后重试" |
| R3 | 模型返回非法或非 HTML 结构 | 无法预览 | 中 | 后端剥离 ```html 包裹、提取 `<!doctype>` 起止片段；结构校验 + 一次定向修复；仍失败给明确原因 |
| R4 | 生成代码含外链（字体/CDN）导致加载失败或泄露 | 空白/慢/合规风险 | 中 | 提示词禁止外链 + validator 正则拦截 + CSP `default-src 'none'` 双重收口 |
| R5 | visitor_id 被猜测或复制，越权读取他人记录 | 数据泄露 | 低（UUID v4）但其为唯一凭证 | 仅走请求体、服务端强制 `(id, visitor_id)` 双条件、404 不区分无权；文档明示"演示级身份，非生产鉴权"；后续可加签名/短期 token |
| R6 | 无登录导致接口被刷，产生 AI 成本 | 资源消耗 | 中 | 单 visitor 并发上限 1、每分钟提交上限 3（服务端计数）；请求体长度上限；失败快速返回 |
| R7 | db_mode=single 共用库，表名冲突 | 建表失败/污染 | 低 | 统一 `studio_` 前缀；建表前 `get_table_names` 比对；只新建、不改既有列 |
| R8 | 生成产物存在 XSS 尝试或恶意脚本 | 影响宿主页 | 低 | 不授予 `allow-same-origin`，脚本运行于不透明源；父页不使用 `eval`/`innerHTML` 处理子帧消息；CSP 限制外连 |
| R9 | 刷新或关页导致记录卡在 `running` | 历史出现"永久进行中" | 高 | 阶段落库 + 150s 惰性中断判定；前端进入时批量校正显示状态；提供重试入口 |
| R10 | 中文排版与字体在 iframe 内缺失 | 观感差 | 低 | 提示词要求系统字体栈（`system-ui, "PingFang SC", "Noto Sans SC"`），禁用外部字体请求 |
| R11 | 轮询过于频繁造成负载 | 后端压力 | 中 | 1200ms 起、失败退避、终态停止、页面隐藏时暂停轮询 |
| R12 | 迭代上下文过长导致质量下降/超限 | 迭代失败 | 中 | 迭代只带上一版 `plan_json` + 代码结构摘要（不传完整代码全文）；必要时截断并保留骨架 |
| R13 | 数据模型无法后续改列（建表仅支持追加可空列） | 迁移受限 | 中 | 本期字段一次定义完整；预留 `meta_json`（text）承载后续扩展 |
| R14 | 预览区与生成内容高度/滚动不一致 | 交互错觉 | 低 | iframe 固定容器高度 + 内部滚动 + 缩放适配；不依赖子帧高度回传 |
| R15 | 设计令牌被硬编码颜色破坏一致性 | 视觉不统一 | 中 | 组件仅用语义化 token；代码评审点检 `bg-[#`、`text-[#` 等硬编码 |

---

## 八、交付边界与下一步

- 本轮仅输出设计，不产出页面与接口实现。
- 待确认后可进入编码阶段，建议实施顺序：建表（`studio_requirements`、`studio_generations`）→ 生成接口与编排服务 → 三栏工作台与预览 → 历史与复用 → 校验与异常态。
- 需在编码前锁定的三个参数：单次生成总预算（默认 120s）、代码输出上限（默认 ~16k tokens）、历史保留策略（默认不自动清理）。
