import type { GenerationState } from '@/lib/studio';

export interface StageMeta {
  key: string;
  label: string;
  hint: string;
}

export const STAGES: StageMeta[] = [
  { key: 'understand', label: '理解需求', hint: '提炼应用类型、核心对象与关键动作' },
  { key: 'plan', label: '拆解功能', hint: '只保留必要功能，不扩张范围' },
  { key: 'compose', label: '规划结构', hint: '确定页面区块、数据字段与主交互' },
  { key: 'generate', label: '生成代码', hint: '产出单文件 HTML，内联样式与脚本' },
  { key: 'validate', label: '自检运行', hint: '检查结构、脚本、交互与外部依赖' },
];

export type StageStatus = 'idle' | 'active' | 'done' | 'failed';

export function stageStatus(index: number, generation: GenerationState | null): StageStatus {
  if (!generation) return 'idle';
  const failed = generation.status === 'failed' || generation.status === 'interrupted';
  if (failed && index === generation.stage_index) return 'failed';
  if (generation.status === 'completed') return 'done';
  if (index < generation.stage_index) return 'done';
  if (failed) return 'idle';
  if (index === generation.stage_index) return 'active';
  return 'idle';
}

export function stageSummary(index: number, generation: GenerationState | null): string {
  if (!generation) return STAGES[index].hint;
  const plan = generation.plan;

  if (index === 0) {
    if (plan?.summary) return plan.summary;
    if (plan?.app_type) return `识别为${plan.app_type}`;
    return '正在判断应用类型与核心对象';
  }
  if (index === 1) {
    if (plan?.features?.length) return plan.features.map((feature) => feature.name).join(' · ');
    return '正在拆解必要功能';
  }
  if (index === 2) {
    if (plan?.blocks?.length) return plan.blocks.join(' → ');
    return '正在规划页面区块与交互';
  }
  if (index === 3) {
    if (generation.code_lines) return `已产出 ${generation.code_lines} 行单文件代码`;
    return '正在写入 HTML、样式与脚本';
  }
  if (generation.checks.length) {
    const passed = generation.checks.filter((check) => check.passed).length;
    return `${passed}/${generation.checks.length} 项检查通过`;
  }
  return '正在检查结构与交互';
}

export function formatDuration(ms?: number | null): string {
  if (!ms || ms < 0) return '—';
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} 分 ${Math.round(seconds % 60)} 秒`;
}
