---
last_updated: 2026-12-16T09:45:00Z
---

# Architecture Design

## System Overview

前后端分离的单页 Web 应用。前端为 React + Vite 工作台（需求输入、智能体编排时间线、代码流、iframe 预览、历史抽屉）；后端为 FuncSea（Atoms Cloud）提供数据表、对象级 CRUD 与边缘函数，边缘函数调用 aihub 完成真实代码生成。访客身份由浏览器持久化的 visitor id 表达，无需注册登录。

## Tech Stack

- 前端：React 19 + Vite + TypeScript + Tailwind CSS + shadcn/ui，GSAP 负责编排/入场动画，iframe sandbox 承载生成应用。
- 后端：FuncSea（Atoms Cloud，db_mode=single）：PostgreSQL 表 + FastAPI 边缘函数。
- AI：claude-opus-4.6 [gentxt]（代码生成与需求补全）。

## Module Design
| Module | Responsibility | Key Files |
|--------|---------------|-----------|
| 工作台外壳 | 顶栏、页面路由、全局状态、主题变量 | app/frontend/src/App.tsx, src/index.css |
| 需求输入 | 多行需求编辑器、示例需求、校验、提交 | src/components/workspace/RequirementComposer.tsx |
| 智能体编排 | 步骤时间线、状态机、流式事件消费 | src/components/workspace/AgentTimeline.tsx, src/hooks/useGeneration.ts |
| 代码流 | 生成代码的分段展示与阶段标签 | src/components/workspace/CodeStream.tsx |
| 预览 | sandbox iframe、视口切换、刷新、全屏、错误拦截 | src/components/workspace/PreviewStage.tsx |
| 历史与复用 | 记录列表、详情回看、复用重新生成 | src/components/workspace/HistoryPanel.tsx |
| 生成服务 | 提示词装配、模型调用、产物清洗、失败兜底 | app/backend/app/routers/generations.py |
| 数据模型 | requirements、generations 两张表 + 访问策略 | app/backend/README.md 契约 |

## Tech Decisions
| Decision | Choice | Rationale |
|----------|--------|-----------|
| 生成产物形态 | 单文件 HTML（内联 CSS/JS） | 无需构建即可运行，ifront 预览开销低，失败面小 |
| 预览隔离 | iframe srcdoc + sandbox="allow-scripts allow-forms allow-modals" | 允许交互但禁止读取宿主页面与存储 |
| 生成进度 | 后端持久化阶段状态 + 前端轮询 | 无需长连接，刷新后可恢复进度 |
| 身份 | localStorage visitor_id + 请求头透传 | 满足无账号要求，同时支持服务端持久化与查询隔离 |
| 历史复用 | 复制需求文本创建新 requirement 版本 | 保留原始版本可追溯，符合两级模型 |

## File Tree Plan

app/frontend/src/components/workspace/* 为业务组件目录；app/frontend/src/lib/api.ts 统一封装后端调用；app/backend/app/routers 下按资源拆分路由。

## Implementation Guide

1. 先建表（requirements、generations），确认字段契约后再写前端类型。
2. 先打通「提交需求 → 边缘函数生成 → 轮询取回代码 → iframe 渲染」主链路，再补历史与复用。
3. 生成失败必须有明确错误态与重试入口，需求原文不得丢失。
