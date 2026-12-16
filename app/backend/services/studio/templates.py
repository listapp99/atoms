"""Prompt-to-app generation templates.

A template is pure data: it nudges the planner and code generator toward a
recognisable application shape without hard-coding any UI. Adding a new
template means appending one entry here plus, optionally, a template-specific
validation rule in `validator.py`.
"""

from dataclasses import dataclass, field
from typing import Dict, List, Tuple


@dataclass(frozen=True)
class Template:
    id: str
    label: str
    triggers: Tuple[str, ...]
    scaffold: str
    data_hint: str
    interaction_hint: str
    design_hint: str
    sample_prompt: str
    required_markers: Tuple[str, ...] = field(default_factory=tuple)


TEMPLATES: List[Template] = [
    Template(
        id="ledger",
        label="记账与预算",
        triggers=("记账", "支出", "收入", "预算", "账单", "花销", "理财", "费用"),
        scaffold="顶部本月汇总 → 新增记录表单 → 分类筛选 → 记录列表 → 分类占比",
        data_hint="records[{id,title,amount,type,category,date,note}]；汇总由记录实时计算",
        interaction_hint="新增记录、删除记录、按类型或分类筛选、金额合计随数据变化",
        design_hint="数字表格对齐、金额用等宽字形、空列表给出引导文案",
        sample_prompt="做一个记账小工具，可以添加支出和收入，按分类统计本月花销，并显示本月结余。",
        required_markers=("input",),
    ),
    Template(
        id="kanban",
        label="任务看板",
        triggers=("看板", "任务", "待办", "todo", "项目进度", "卡片看板"),
        scaffold="顶部统计 → 新建任务 → 三列状态泳道 → 任务卡片操作",
        data_hint="tasks[{id,title,owner,priority,status}]；status 为 todo/doing/done",
        interaction_hint="新建任务、在三列之间移动任务、按优先级筛选、完成计数",
        design_hint="列宽稳定、卡片信息密度适中、状态用文字标签而非仅靠颜色",
        sample_prompt="做一个团队任务看板，任务可以新建，能在待办/进行中/已完成三列之间移动，并统计每列数量。",
        required_markers=("button",),
    ),
    Template(
        id="booking",
        label="预约与登记",
        triggers=("预约", "报名", "登记", "订位", "排班", "签到", "表单收集"),
        scaffold="服务说明 → 预约表单（姓名/时间/人数） → 已预约列表 → 冲突提示",
        data_hint="bookings[{id,name,phone,date,time,party,note}]；时间冲突需即时提示",
        interaction_hint="提交预约、校验必填、同一时段重复预约拦截、取消预约",
        design_hint="表单标签在输入框上方、错误信息就地显示、提交后有成功反馈",
        sample_prompt="做一个理发店预约页面，顾客填写姓名、电话、日期和时间段，同一时段不能被重复预约，并列出全部预约。",
        required_markers=("input",),
    ),
    Template(
        id="quiz",
        label="测验与练习",
        triggers=("测验", "答题", "题库", "考试", "练习", "单词卡", "问卷"),
        scaffold="进度指示 → 题目区 → 选项按钮 → 即时判定与解析 → 结果页",
        data_hint="questions[{id,text,options[],answer,explain}]；当前题号与得分存在于内存",
        interaction_hint="选择选项、显示对错、下一题、最终得分与重做",
        design_hint="题目字号较大、选项整块可点击、进度条与题号同步",
        sample_prompt="做一个 JavaScript 基础测验，5 道单选题，选择后立即显示对错和解析，最后给出得分并可以重做。",
        required_markers=("button",),
    ),
    Template(
        id="dashboard",
        label="数据看板",
        triggers=(
            "看板数据",
            "统计",
            "报表",
            "指标",
            "图表",
            "仪表盘",
            "趋势",
            "柱状图",
            "折线图",
            "销售额",
            "营收",
            "订单数",
            "客单价",
        ),
        scaffold="标题与时间范围 → 关键指标卡 → 趋势图（纯 DOM 或 SVG）→ 明细表",
        data_hint="series[{label,value}]；指标由 series 汇总得出",
        interaction_hint="切换时间范围、按维度筛选、指标与图表同步更新",
        design_hint="数字用等宽字形、图表用内联 SVG 不引外部库",
        sample_prompt="做一个月度销售看板，展示总销售额、订单数、客单价，用简单柱状图对比最近六个月，并能切换季度。",
        required_markers=("button",),
    ),
    Template(
        id="generic",
        label="通用应用",
        triggers=(),
        scaffold="标题与说明 → 主要内容区 → 操作控件 → 结果反馈区",
        data_hint="按需求推导最少字段；复杂状态保持内存即可",
        interaction_hint="至少一个能真实改变页面内容的交互",
        design_hint="信息层级清晰、留白充足、文案具体",
        sample_prompt="做一个番茄钟计时器，可以开始、暂停和重置，显示当前剩余时间。",
        required_markers=("button", "input"),
    ),
]

_BY_ID: Dict[str, Template] = {template.id: template for template in TEMPLATES}


def _score(prompt: str, template: Template) -> int:
    """Sum the length of every distinct trigger that appears in the prompt.

    Summing (instead of picking the single longest hit) keeps specific templates
    ahead of ones that merely share a generic word: a sales dashboard mentions
    销售额/订单数/客单价, so it outranks the lone 看板 hit from the kanban list.
    """
    total = 0
    for trigger in template.triggers:
        if trigger.lower() in prompt:
            total += len(trigger)
    return total


def match_template(prompt: str, explicit_id: str | None = None) -> Template:
    """Resolve a template by explicit id, then by highest trigger score, else generic."""
    if explicit_id and explicit_id in _BY_ID:
        return _BY_ID[explicit_id]

    lowered = prompt.lower()
    best: Template | None = None
    best_score = 0
    for template in TEMPLATES:
        score = _score(lowered, template)
        if score > best_score:
            best, best_score = template, score
    return best or _BY_ID["generic"]


def template_samples() -> List[Template]:
    """Ordered samples for the composer's quick-start chips."""
    order = ["ledger", "kanban", "quiz", "booking", "dashboard"]
    return [_BY_ID[template_id] for template_id in order if template_id in _BY_ID]
