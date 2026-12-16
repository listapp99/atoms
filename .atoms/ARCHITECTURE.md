---
last_updated: 2026-12-16T10:10:00Z
---

# Architecture Design

## System Overview

前后端分离单页应用。前端 React + Vite + TS + Tailwind/shadcn 三栏工作台（需求对话区 360px / 智能体执行面板 320px / 预览与代码面板 flex）。后端 FuncSea（Atoms Cloud, db_mode=single）FastAPI + PostgreSQL，自定义 `/api/v1/studio/*` 路由承载匿名访客作用域。生成链路由 `services/studio` 编排：规划（结构化 JSON）→ 代码（单文件 HTML）→ 校验（+一次修复）。预览由 `iframe srcdoc` + sandbox 无 same-origin 隔离。匿名身份为 localStorage 中的 `visitor_id`（UUID v4），仅经请求体传递。

## Tech Stack

- 前端：React + Vite + TypeScript + Tailwind CSS + shadcn/ui（仅语义化 token）；web-sdk `client.apiCall.invoke`。
- 后端：FuncSea FastAPI（AsyncSession + SQLAlchemy 2.0），`AIHubService.gentxt`。
- AI：claude-opus-4.6 [gentxt]（规划 + 代码），deepseek-v4-pro 兜底。
- 数据：PostgreSQL 两张表 `studio_requirements` / `studio_generations`。

## Module Design
| Module | Responsibility | Key Files |
|--------|---------------|-----------|
| AppShell | 顶栏（标记/新建/历史）、三栏骨架、1024px 断点 | app/frontend/src/App.tsx, components/studio/StudioShell.tsx |
| RequirementComposer | 需求输入、示例 chips、校验、提交/迭代指令 | components/studio/RequirementComposer.tsx |
| AgentTimeline | 5 阶段时间线、真实摘要、失败原因与重试 | components/studio/AgentTimeline.tsx |
| PreviewStage | srcdoc iframe、桌面/移动视口、刷新、全屏、错误覆盖层 | components/studio/PreviewStage.tsx |
| CodePanel | 只读代码、行数、复制、下载 | components/studio/CodePanel.tsx |
| HistoryDrawer | 记录列表、状态徽标、复用重新生成、删除 | components/studio/HistoryDrawer.tsx |
| useStudioSession | 状态机 + 1200ms 轮询（失败退避、终态停止、隐藏暂停） | hooks/useStudioSession.ts |
| studioApi | apiCall 封装、visitor_id、错误规整 | lib/studioApi.ts |
| routers/studio | 5 个端点、visitor 校验、404 不区分无权 | app/backend/routers/studio.py |
| orchestrator | 阶段推进、落库、失败归因、120s 预算 | app/backend/services/studio/orchestrator.py |
| planner / codegen / validator | 结构化规划 / 单文件 HTML / 结构+语法+外链校验 | services/studio/{planner,codegen,validator}.py |
| templates | 模板注册表（扩展点） | services/studio/templates.py |

## Tech Decisions
| Decision | Choice | Rationale |
|----------|--------|-----------|
| 产物形态 | 单文件 HTML（内联 CSS/JS） | 零构建直接 srcdoc 运行，失败面最小 |
| 进度呈现 | 阶段落库 + 前端轮询 | 无长连接依赖，可跨刷新恢复真实进度 |
| 调用粒度 | 2 次（规划 JSON → 代码 HTML） | 规划可校验、可作阶段摘要、可单独重试 |
| 校验位置 | 后端权威 + 一次定向修复 | 校验结果需持久化为状态与错误原因 |
| 身份 | 匿名 visitor_id，仅请求体 | 无账号要求；避免 URL 日志留痕 |
| 数据访问 | 自定义 `/api/v1/studio/*` | entities 绑定登录用户，无法承载匿名作用域 |
| 事务边界 | 每阶段 commit 后调 AI | 避免长事务横跨慢调用，轮询可读 |
| 表命名 | `studio_` 前缀 | 共用库避免冲突，仅新建不改列 |

## File Tree Plan

app/frontend/src/components/studio/*、hooks/useStudioSession.ts、lib/studioApi.ts；app/backend/routers/studio.py、services/studio/{orchestrator,planner,codegen,validator,templates,promptkit}.py。

## Implementation Guide

1. 建表前 `get_table_names` 比对，仅新建 `studio_*` 两表。
2. 先打通 提交 → 编排 → 轮询 → iframe 渲染 主链路，再补历史/复用/迭代。
3. 沙箱：`sandbox="allow-scripts allow-forms allow-modals"`，注入 CSP `default-src 'none'`，validator 拦截外链。
4. 预算：总 120s（规划 25s / 代码 85s / 修复 20s）；输出上限 ~16k tokens。
5. 中断：`running` 且 150s 未更新，读取时惰性改 `interrupted`。
