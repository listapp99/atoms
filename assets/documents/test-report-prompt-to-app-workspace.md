# Prompt-to-App 工作台｜功能测试报告

| 项目 | 内容 |
|---|---|
| 文档版本 | v1.0 |
| 阶段 | 功能测试（测试智能体） |
| 被测版本 | 基础骨架 + 核心主链路（提交需求 → 五阶段编排 → 代码生成 → 沙箱预览） |
| 测试方式 | 接口级实测 + 模块级单测式验证 + 源码静态核对 |
| 本轮原则 | 只报问题，不实施修复 |

---

## 一、测试用例清单

### A. 核心主流程（TC-01 ~ TC-09）

| 编号 | 用例 | 预期 |
|---|---|---|
| TC-01 | 后端健康检查 | `/health` 返回 200 |
| TC-02 | 模板示例接口 | `/studio/templates` 返回 200 且含 5 条示例 |
| TC-03 | 创建生成任务（合法需求） | 返回 requirement_id / generation_id / version=1 |
| TC-04 | 执行生成并等待完成 | 状态流转至 completed，写入 plan/code/checks |
| TC-05 | 五阶段进度可轮询 | state 接口按阶段推进返回 stage_index 0→4 |
| TC-06 | 生成结果自检 | checks 全部 passed |
| TC-07 | 代码行数与耗时落库 | code_lines / duration_ms 非空 |
| TC-08 | 模板自动匹配（记账/看板/测验/预约/番茄钟） | 命中对应模板，番茄钟回退 generic |
| TC-09 | 预览沙箱属性配置 | sandbox 不含 allow-same-origin，含 referrerPolicy |

### B. 数据持久化（TC-10 ~ TC-15）

| 编号 | 用例 | 预期 |
|---|---|---|
| TC-10 | 生成记录落库 | studio_requirements / studio_generations 有对应行 |
| TC-11 | 失败记录也持久化 | 记录 status=failed 且保留已完成的阶段信息 |
| TC-12 | 历史列表按访客隔离 | 其他访客查询返回空列表 |
| TC-13 | 详情接口版本链 | 返回该需求下全部版本 |
| TC-14 | 删除需求级联删除版本 | 删除后列表为空、版本查询 404 |
| TC-15 | 数据无孤儿行 | generations 无悬挂 requirement_id |

### C. 历史复用（TC-16 ~ TC-19）

| 编号 | 用例 | 预期 |
|---|---|---|
| TC-16 | 复用历史需求重新生成 | 版本号递增为 v2 |
| TC-17 | 版本上限保护 | 超过上限返回 400 且提示新建应用 |
| TC-18 | 历史点击查看（只读） | 载入版本但不触发新生成 |
| TC-19 | 访客清理后不可见 | 换 visitor id 查不到旧记录 |

### D. 异常场景（TC-20 ~ TC-25）

| 编号 | 用例 | 预期 |
|---|---|---|
| TC-20 | 空需求提交 | 422，不落库 |
| TC-21 | 过短需求（3 字） | 422，不落库 |
| TC-22 | 非法 visitor id（长度不足） | 422 |
| TC-23 | 查询不存在的生成任务 | 404，不泄露信息 |
| TC-24 | AI 服务异常时 | 记录 failed + error_code + 可读原因 |
| TC-25 | 生成中途刷新页面 | 恢复进度且记录不永久卡住 |

### E. 预览沙箱与产物校验（TC-26 ~ TC-31）

| 编号 | 用例 | 预期 |
|---|---|---|
| TC-26 | 非法产物（无 doctype/无脚本/无控件） | 全部检查项判失败 |
| TC-27 | 含外链资源 | 拦截并判失败 |
| TC-28 | 使用 localStorage | 拦截并判失败 |
| TC-29 | 模型输出带 ```html 包裹 | 正确剥离 |
| TC-30 | CSP 注入 | 输出含 Content-Security-Policy |
| TC-31 | 功能完整但文案简短的页面 | 应通过 |

---

## 二、逐项执行结果

| 编号 | 结果 | 实测证据 |
|---|---|---|
| TC-01 | 通过 | `/health` → 200 |
| TC-02 | 通过 | 200，返回 `['记账与预算','任务看板','测验与练习','预约与登记','数据看板']` |
| TC-03 | 通过 | 返回 `{requirement_id:1, generation_id:1, version:1}` |
| TC-04 | 通过（首轮） | 首轮实测：status=completed，98.2s，893 行 |
| TC-05 | 通过 | 轮询记录到 understand(0) → compose(2) → 终态；阶段逐段落库可见 |
| TC-06 | 通过（首轮） | 9/9 项检查 passed（文档结构、脚本、交互控件、模板元素、标题、无外链、无存储、体积、正文） |
| TC-07 | 通过 | code_lines=893，duration_ms=98206 |
| TC-08 | 部分失败 | 记账/看板/测验/预约/番茄钟 5 项命中正确；**数据看板示例需求误命中「任务看板」** |
| TC-09 | 通过 | `sandbox="allow-scripts allow-forms allow-modals"`，无 allow-same-origin，含 referrerPolicy |
| TC-10 | 通过 | 生成后两表均有记录 |
| TC-11 | 通过 | 失败记录 detail 返回 `status=failed, version=1, stage_index=2` |
| TC-12 | 通过 | 另一 visitor 查询 → `{"items":[],"total":0}` |
| TC-13 | 通过 | detail 返回 generations 版本数组 |
| TC-14 | 通过 | 删除后 `{"ok":true}`，列表空，state 接口 404 |
| TC-15 | 通过 | 断言 orphan generations = 0 |
| TC-16 | 通过 | 带 requirement_id 再次 prepare → version=2 |
| TC-17 | 通过 | 第 12 次复用被拦截：400「这条记录已经生成较多版本，请新建一个应用继续」 |
| TC-18 | 通过（静态确认） | `loadGeneration` 只读取 state，不调用 prepare/run |
| TC-19 | 通过 | 换 visitor 后列表为空 |
| TC-20 | 通过 | HTTP 422 |
| TC-21 | 通过 | HTTP 422 |
| TC-22 | 通过 | HTTP 422（visitor_id 长度 < 8） |
| TC-23 | 通过 | 404 + `找不到这次生成任务`，文案不区分「无权」 |
| TC-24 | 通过 | 记录 failed / error_code=model_error / message 可读；阶段停留在 compose 且保留 plan |
| TC-25 | **失败** | 见 BUG-02：running 状态重跑被直接 return，页面刷新后无法续跑 |
| TC-26 | 通过 | 缺 doctype/脚本/控件/模板元素 均 correct 判失败 |
| TC-27 | 通过 | `https://cdn...` 外链被拦截 |
| TC-28 | 通过 | localStorage 使用被拦截 |
| TC-29 | 通过 | ```html 包裹可正确剥离 |
| TC-30 | 通过 | CSP meta 注入成功 |
| TC-31 | **失败** | 见 BUG-03：功能完整的短文案页面被判「可见正文过少」 |

补充环境事实：本轮第二次全链路复测时，AI 侧返回
`403 insufficient_ai_balance（AI balance is insufficient to finish the operation）`，
导致 staging 阶段直接失败。该现象与业务代码无关，但会阻断演示，需先充值/确认额度（见 BUG-01）。

---

## 三、问题清单（按严重等级）

### BUG-01｜AI 额度不足导致所有生成失败｜P0 阻断
- **现象**：任意需求提交后，规划阶段成功、代码阶段失败，最终记录 failed，错误码 model_error。
- **根因**：平台 AI 网关返回 403 `insufficient_ai_balance`，非代码逻辑问题。
- **复现**：`POST /api/v1/studio/generations/run` 任意 generation_id；日志 `openai.PermissionDeniedError: 403 ... AI balance is insufficient`。
- **修复建议**：充值账户 AI 额度；同时在错误映射中把该错误归为 `quota_exceeded` 并给出「服务额度不足，请稍后重试」的用户文案，避免暴露 PermissionDeniedError。

### BUG-02｜生成中途刷新后任务永久卡在 running｜P1 严重
- **现象**：生成过程中刷新页面，前端会重新调用 run，但后端 `run_generation` 开头 `if context["status"] in ("running","completed"): return` 直接返回，不再推进；记录停留在 running，只能等 180s 惰性判定变 interrupted。
- **影响**：用户看到「生成中」持续 3 分钟无进展，体验等同假死；违背 PRD「刷新可恢复进度」。
- **复现**：提交需求 → 在生成中刷新页面 → 观察 state 持续返回 running/stage 不前进。
- **修复建议**：run 入口对 running 做「租约」判断（如 updated_at 超过 30s 才允许接管重跑），或在恢复时直接标记 interrupted 并提示重新生成。

### BUG-03｜正文阈值会误杀合法页面｜P1 严重
- **现象**：校验器要求可见正文 ≥120 字，一个功能完整、按钮与输出齐全的计时器页面被判失败，触发一次无谓修复，修复再失败则整体失败。
- **影响**：低文案密度的工具类应用（计时器、计算器、转换器）成功率被系统性压低，且浪费一次完整代码生成调用。
- **复现**：`validate_html(短文案但含 button/output/script 的页面, ('button',))` → ok=False，失败项 `正文内容：可见正文过少`。
- **修复建议**：改为「正文 ≥40 字 或 交互控件 ≥1 且输出节点 ≥1」的组合判定；或按模板区分阈值。

### BUG-04｜「数据看板」示例需求命中错误模板｜P2 一般
- **现象**：dashboard 的 sample_prompt（月度销售看板/柱状图/切换季度）被 `kanban` 的「看板」二字抢先匹配（匹配按最长触发词，但「看板」与「看板数据」排序不利）。
- **影响**：示例 chips 点击后拿到错误的 scaffold/data_hint，生成结果偏向任务列而非图表；影响示例开箱质量。
- **复现**：`match_template('做一个月度销售看板，展示总销售额、订单数、客单价…')` → `kanban`（应为 dashboard）。
- **修复建议**：把 dashboard 触发词改为更具体组合（如「统计」「报表」「柱状图」「指标」），或调整匹配优先级为「更具体的模板优先于更短的触发词」。

### BUG-05｜迭代生成时预览被清空，未保留上一版｜P2 一般
- **现象**：`PreviewStage` 中 `code = generation?.status === 'completed' ? generation.code : null`，一旦进入 v2 生成态，预览立即回到骨架，上一版结果消失。
- **影响**：与设计说明「迭代时保留上一版避免闪白」冲突；用户点击「继续调整」后看不到对比基线。
- **复现**：完成 v1 → 提交迭代指令 → 生成过程中观察预览区。
- **修复建议**：把「最近一次 completed 的代码」与「当前 generation」分离保存在会话状态里，生成中继续渲染上一版并叠加进度提示。

### BUG-06｜缺少提交频次与并发保护｜P2 一般
- **现象**：架构风险清单 R6 承诺「单访客并发 1、每分钟 3 次、请求体上限」，代码中未实现任何 rate limit 或并发锁。
- **影响**：无登录场景下可被连续刷生成请求，直接消耗 AI 额度（与 BUG-01 叠加风险更高）。
- **复现**：同一 visitor 连续调用 prepare + run，无任何拦截。
- **修复建议**：在 prepare 阶段统计该 visitor 近 60s 的 generation 数并限制；对同一 requirement 加运行中互斥。

### BUG-07｜总预算常量未生效｜P3 轻微
- **现象**：`TOTAL_BUDGET = 150` 定义后从未使用，仅 PLAN_TIMEOUT(40) + CODE_TIMEOUT(100) 两个分段超时。
- **影响**：极端情况下规划 40s + 代码 100s + 修复 100s 可超过声明的总预算，前端 300s 虽兜住但编排实际无总闸。
- **复现**：静态核对 `rg TOTAL_BUDGET` 仅定义处出现。
- **修复建议**：用 deadline 贯穿，每次 await 前计算剩余时间。

### BUG-08｜中断判定阈值大于总预算｜P3 轻微
- **现象**：`STALE_SECONDS=180` 而预算为 150s，进程崩溃后记录会在 running 停留 3 分钟才被判定中断。
- **修复建议**：改为 60~90s，并与前端轮询退避配合。

### BUG-09｜移动端预览折叠类名冗余 / 测试数据残留｜P3 轻微
- **现象**：`previewCollapsed ? 'hidden' : 'block'` 与 `previewCollapsed ? 'lg:block' : ''` 两条同时控制同一元素，逻辑可用但易误读；另外库中残留 3 条测试需求 / 6 条测试版本（failed 5、completed 1），属于测试数据，不影响其他访客（按 visitor 隔离）。
- **修复建议**：折叠逻辑收敛为单条 `cn` 表达式；上线前清理测试 visitor 数据。

---

## 四、回归建议清单

优先级从高到低，每条都可独立验收：

1. **额度与错误映射回归**：恢复 AI 额度后，用「记账工具」跑通一次完整生成；同时构造额度不足场景，确认前端显示的是可读文案而非 PermissionDeniedError。
2. **刷新恢复回归**：提交后 10s 内刷新页面，确认能继续推进至 completed；或明确显示「已中断，点击重新生成」且可一键重试。
3. **校验阈值回归**：用「计时器」「单位换算」这类低文案需求各生成一次，确认不再因「正文过少」失败；同时确认空页面仍能被拦截（两向都要测）。
4. **模板匹配回归**：遍历 5 条示例 chips 的 sample_prompt，断言 `match_template(sample) === 该模板 id`，并加入自动化断言防止再次错配。
5. **迭代预览回归**：完成 v1 后提交迭代，确认生成过程中预览仍显示 v1，完成后切换为 v2。
6. **频次限制回归**：同一 visitor 1 分钟内第 4 次提交应被拒绝并提示；同一记录并发两次 run 应只有一次生效。
7. **持久化回归**：完成 → 刷新 → 历史仍在；打开详情 → 需求原文/代码/预览三视图一致；删除后级联清理无孤儿行（断言 orphan=0）。
8. **沙箱回归**：在生成代码里刻意注入 `window.parent.document`、`localStorage`、`fetch('https://example.com')`，确认均被 CSP / sandbox 阻断且预览不白屏。
9. **响应式回归**：375 / 768 / 1024 / 1440 四档检查三栏堆叠、预览折叠、提交按钮不被键盘遮挡。
10. **测试数据清理**：上线演示前清空 `studio_*` 表中的测试 visitor 记录。

---

## 五、结论

- 主链路在额度正常时可端到端跑通（首轮实测 98s / 893 行 / 9 项自检全通过），持久化、访客隔离、版本递增、上限保护、级联删除均已验证有效。
- 当前阻断演示的问题是 AI 额度（P0，非代码缺陷）。
- 代码层面需要优先处理的是两处逻辑缺陷：刷新后任务卡死（P1）与正文阈值误杀（P1），其余为一般与轻微问题。
