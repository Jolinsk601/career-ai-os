import type {
  CareerCoachAction,
  CareerCoachContext,
  CareerCoachMessage,
  CareerCoachReply,
  CareerCoachScenario,
} from "@/types/career-coach";

export interface CareerCoachService {
  reply(
    context: CareerCoachContext,
    history: readonly CareerCoachMessage[],
    message: string,
  ): Promise<CareerCoachReply>;
}

function action(
  label: string,
  href: CareerCoachAction["href"],
): CareerCoachAction {
  return { label, href };
}

function detectScenario(message: string): CareerCoachScenario {
  if (/为什么.*能力|能力.*为什么|能力差距|gap/i.test(message)) {
    return "ability-explanation";
  }
  if (/任务|太难|太简单|换一个|调整/.test(message)) {
    return "task-adjustment";
  }
  if (/现在.*学|应该.*学|成长路线|路线|下一步/.test(message)) {
    return "roadmap";
  }
  if (/适合|转行|转型|职业目标|目标岗位/.test(message)) {
    return "career-goal";
  }
  return "general";
}

/** DeepSeek 不可用时的透明上下文建议，不执行目标、路线或任务变更。 */
export class MockCareerCoachService implements CareerCoachService {
  async reply(
    context: CareerCoachContext,
    _history: readonly CareerCoachMessage[],
    message: string,
  ): Promise<CareerCoachReply> {
    const scenario = detectScenario(message);
    const coreGap = context.gapAnalysis.priorityOrder[0] ?? "当前核心能力";
    const gapDetail = context.abilityProfile.abilities.find(
      (ability) => ability.abilityName === coreGap,
    );
    const currentTask = context.currentTasks.find(
      (task) => task.status !== "completed",
    );
    const recentGrowth = context.growthRecord.abilityChanges.at(-1);
    const currentTaskObjective = currentTask?.objective.replace(/[。.!！]+$/, "");

    if (scenario === "career-goal") {
      return {
        scenario,
        content: `从当前画像看，你与“${context.targetRole.roleName}”的已评估能力等级覆盖约为 ${Math.round(context.abilityProfile.overallMatchScore * 100)}%。这不是 Offer 概率。你的可迁移优势包括${context.userProfile.strengths.slice(0, 3).join("、") || "已有职业经历"}。当前最需要验证的是“${coreGap}”，${gapDetail ? `目前 Lv${gapDetail.currentLevel}，目标 Lv${gapDetail.targetLevel}` : "仍缺少稳定能力证据"}。因此这个方向可以继续探索，但应通过当前路线和任务产出持续验证，而不是只依赖一次问卷结论。`,
        suggestedActions: [
          action("查看职业画像", "/career-goals"),
          action("查看能力差距", "/ability-growth"),
        ],
        source: "mock",
      };
    }

    if (scenario === "roadmap") {
      return {
        scenario,
        content: `你目前处于“${context.currentStage.stageName}”阶段，阶段目标是：${context.currentStage.objective}。现在应优先补齐“${coreGap}”，并完成当前阶段的可验证产出。${currentTask ? `建议先继续任务“${currentTask.title}”，因为它服务于当前阶段的基础能力。` : "当前没有待完成任务，可以从路线页确认下一阶段。"} 不建议在当前阶段直接跳到复杂项目。`,
        suggestedActions: [
          action("查看成长路线", "/growth-roadmap"),
          action("进入任务中心", "/daily-tasks"),
        ],
        source: "mock",
      };
    }

    if (scenario === "task-adjustment") {
      return {
        scenario,
        content: `${currentTask ? `当前任务“${currentTask.title}”属于 L${currentTask.learningLevel}，目标是${currentTaskObjective}。` : "当前没有待完成任务。"} 如果感觉难度过高，可以先在任务中心更换同阶段、同能力等级的任务；系统会记录更换行为，但不会自动跳过前置阶段。建议优先选择更小的实践产出，并在提交中说明卡点，Task Evaluation 会据此调整后续建议。`,
        suggestedActions: [action("调整当前任务", "/daily-tasks")],
        source: "mock",
      };
    }

    if (scenario === "ability-explanation") {
      return {
        scenario,
        content: `“${coreGap}”之所以优先，是因为它直接影响目标岗位“${context.targetRole.roleName}”的核心职责。${gapDetail ? `你的当前等级为 Lv${gapDetail.currentLevel}、目标等级为 Lv${gapDetail.targetLevel}，还差 ${gapDetail.gapLevel} 级，当前 confidence 为 ${Math.round(gapDetail.confidence * 100)}%。` : "当前还缺少足够证据判断真实水平。"} 补齐它不是为了增加标签，而是为了形成可以通过任务成果和职业资产验证的能力证明。`,
        suggestedActions: [
          action("查看能力变化", "/ability-growth"),
          action("查看职业资产", "/career-assets"),
        ],
        source: "mock",
      };
    }

    return {
      scenario,
      content: `你当前的目标是“${context.targetRole.roleName}”，处于“${context.currentStage.stageName}”阶段，核心 Gap 是“${coreGap}”。${recentGrowth ? `最近一次成长记录显示：${recentGrowth.abilityName} 从 Lv${recentGrowth.previousLevel} 更新到 Lv${recentGrowth.currentLevel}。` : "目前还需要通过任务提交积累成长证据。"} 我可以继续帮你讨论职业目标、成长路线、任务难度或能力差距。`,
      suggestedActions: [
        action("查看成长路线", "/growth-roadmap"),
        action("查看今日任务", "/daily-tasks"),
      ],
      source: "mock",
    };
  }
}

export const mockCareerCoachService = new MockCareerCoachService();
