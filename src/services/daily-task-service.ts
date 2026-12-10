import type {
  DailyTaskType,
  LearningMode,
  TaskLearningLevel,
} from "@/types/daily-task";
import { getTaskLearningLevel } from "@/lib/task-learning-level";
import type {
  DailyTaskGenerationResult,
  TaskAgentContext,
  TaskGenerationOptions,
} from "@/types/task-agent";

export interface DailyTaskService {
  generateDailyTasks(
    context: TaskAgentContext,
    options: TaskGenerationOptions,
  ): Promise<DailyTaskGenerationResult>;
}

interface DailyTaskDraft {
  title: string;
  description: string;
  learningLevel: TaskLearningLevel;
  objective: string;
  learningContent: string[];
  practiceOutput: string;
  taskType: DailyTaskType;
  learningMode: LearningMode;
  relatedAbilities: string[];
  relatedGaps: string[];
  recommendationReason: string;
  estimatedTime: string;
  verification: string;
}

const defaultModeOrder: readonly LearningMode[] = [
  "qa",
  "case-study",
  "hands-on",
];

function createTaskId(stageId: string, order: number): string {
  return `${stageId}-task-${Date.now()}-${order}`;
}

function getStageFocusAbilities(context: TaskAgentContext): string[] {
  const stageGaps = context.currentStage.relatedGaps.filter((ability) =>
    context.careerGapAnalysis.abilityGaps.some(
      (gap) =>
        gap.ability === ability &&
        gap.levelDiff !== null &&
        gap.levelDiff > 0,
    ),
  );
  const candidates = [
    ...stageGaps,
    ...context.currentStage.requiredAbilities,
  ];
  return [...new Set(candidates)].filter(Boolean);
}

function getModeOrder(
  context: TaskAgentContext,
  options: TaskGenerationOptions,
): LearningMode[] {
  if (options.requestedLearningMode) return [options.requestedLearningMode];
  return [
    ...new Set([
      ...context.learningPreference.preferredModes,
      ...defaultModeOrder,
    ]),
  ];
}

function createDraft(
  context: TaskAgentContext,
  ability: string,
  mode: LearningMode,
  sequence: number,
  forcedLearningLevel?: TaskLearningLevel,
): DailyTaskDraft {
  const gap = context.careerGapAnalysis.abilityGaps.find(
    (item) => item.ability === ability,
  );
  const sequenceLabel = sequence > 1 ? ` · 进阶${sequence}` : "";
  const commonReason = `目标是${context.careerGoal.roleName}，当前阶段为${context.currentStage.stageName}，${
    gap && gap.levelDiff !== null && gap.levelDiff > 0
      ? `${ability}仍有${gap.levelDiff}级差距`
      : `需要巩固${ability}`
  }。`;
  const learningLevel =
    forcedLearningLevel ?? getTaskLearningLevel(context, ability);
  const relatedGaps =
    gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [];
  const taskType: DailyTaskType =
    mode === "qa" ? "learning" : mode === "case-study" ? "reflection" : "practice";
  const modeLabel =
    mode === "qa" ? "问答验证" : mode === "case-study" ? "案例拆解" : "实践产出";
  const roleScene = `一个与${context.careerGoal.roleName}真实工作相关的业务场景`;

  if (learningLevel === 0) {
    return {
      title: `为${roleScene}制作${ability}判断卡${sequenceLabel}`,
      description: `选择${roleScene}，记录任务输入、关键动作和结果标准，判断其中需要使用${ability}的环节。`,
      learningLevel,
      objective: `建立${ability}在目标岗位工作场景中的基础判断能力。`,
      learningContent: [
        `选择一个${context.careerGoal.roleName}常见的真实工作场景`,
        `记录场景中的用户问题、约束、动作和预期结果`,
        `指出${ability}能解决的部分、不能解决的部分和需要人工确认的风险`,
      ],
      practiceOutput: `一张${ability}场景判断卡，包含场景、动作、结果标准和风险边界。`,
      taskType,
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps,
      recommendationReason: `${commonReason}先用${modeLabel}建立与岗位工作直接相关的基础证据。`,
      estimatedTime: "25分钟",
      verification: "判断卡必须包含真实场景、至少两个关键动作、一个可检查结果和一个风险说明。",
    };
  }

  if (learningLevel === 1) {
    return {
      title: `用一个真实工作案例完成${ability}基础分析${sequenceLabel}`,
      description: `围绕${roleScene}，完成一次${ability}相关的输入分析、方案选择和结果检查。`,
      learningLevel,
      objective: `能够在明确约束下执行${ability}的基础工作任务。`,
      learningContent: [
        "还原真实案例中的目标、输入、约束和交付对象",
        `完成一次${ability}相关的具体分析或方案草拟`,
        "用一个可观察的结果标准检查方案，并记录需要补充的信息",
      ],
      practiceOutput: `一份${ability}基础分析记录，包含案例背景、分析过程、方案和结果检查。`,
      taskType,
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps,
      recommendationReason: `${commonReason}通过一个具体工作案例验证基础执行能力，不停留在概念记忆。`,
      estimatedTime: "30分钟",
      verification: "提交物必须说明真实对象、执行动作、选择依据和可检查的结果标准。",
    };
  }

  if (learningLevel === 2) {
    return {
      title: `对比两个真实方案并完成${ability}评审${sequenceLabel}`,
      description: `选取两个真实产品、项目或工作方案，围绕${ability}比较取舍并给出明确评审结论。`,
      learningLevel,
      objective: `能够独立完成${ability}相关的方案判断和改进建议。`,
      learningContent: [
        "明确两个方案面对的用户、业务目标和约束条件",
        `从${ability}角度比较关键决策、结果和潜在风险`,
        "提出一项有优先级的改进，并说明验证方式",
      ],
      practiceOutput: `一份${ability}方案评审表，包含对比维度、结论、改进动作和验证指标。`,
      taskType,
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps,
      recommendationReason: `${commonReason}将能力放入真实方案对比中，形成可复核的判断证据。`,
      estimatedTime: "40分钟",
      verification: "评审表必须包含两个真实对象、至少三个比较维度、结论依据和验证指标。",
    };
  }

  if (learningLevel === 3) {
    return {
      title: `为真实业务场景设计${ability}解决方案${sequenceLabel}`,
      description: `针对${roleScene}定义问题、设计方案、处理异常，并说明如何验证${ability}带来的业务结果。`,
      learningLevel,
      objective: `完成从问题定义到结果验证的${ability}方案闭环。`,
      learningContent: [
        "定义用户问题、业务目标、范围和成功标准",
        `设计${ability}相关的工作流程、输入、产出和异常兜底`,
        "提出验证方案，说明如何用数据、用户反馈或交付物判断效果",
      ],
      practiceOutput: `一页${ability}业务方案，包含问题定义、流程、交付物、异常处理和验证指标。`,
      taskType,
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps,
      recommendationReason: `${commonReason}该任务对应目标岗位的真实方案职责，要求形成完整、可评审的工作产出。`,
      estimatedTime: "50分钟",
      verification: "方案必须包含明确业务对象、主流程、至少两个异常处理和可衡量的验证指标。",
    };
  }

  return {
    title: `完成可展示的${ability}实践项目${sequenceLabel}`,
    description: `把${roleScene}中的问题转化为一个可演示、可验证、可复盘的${ability}项目产出。`,
    learningLevel,
    objective: `形成能够证明${ability}达到项目实践层级的职业作品。`,
    learningContent: [
      "明确项目背景、用户、目标、范围和资源限制",
      `完成${ability}相关的方案、流程或原型，并记录关键决策`,
      "设计效果评估、失败兜底和复盘计划",
    ],
    practiceOutput: `一份可展示的${ability}项目作品，包含背景、过程、结果证据和复盘。`,
    taskType,
    learningMode: mode,
    relatedAbilities: [ability],
    relatedGaps,
    recommendationReason: `${commonReason}在前序证据基础上完成真实项目实践，沉淀可用于职业展示的成果。`,
    estimatedTime: "60分钟",
    verification: "项目产出必须包含完整工作流程、至少两个失败场景、结果证据和一项后续改进。",
  };
}

/** DeepSeek 不可用时的确定性 fallback；仍严格受目标、Gap 和当前阶段约束。 */
export class MockDailyTaskService implements DailyTaskService {
  async generateDailyTasks(
    context: TaskAgentContext,
    options: TaskGenerationOptions,
  ): Promise<DailyTaskGenerationResult> {
    const count = Math.min(3, Math.max(1, options.count));
    const abilities = getStageFocusAbilities(context);
    const replacingTask = options.mode === "replacement"
      ? options.replacingTask
      : undefined;
    const replacementAbilities = replacingTask?.relatedAbilities.filter(Boolean) ?? [];
    const focusAbilities = replacementAbilities.length > 0
      ? replacementAbilities
      : abilities.length > 0
        ? abilities
        : [context.currentStage.stageName];
    const modes = getModeOrder(context, options);
    const priorCount = context.activeTasks.length + context.taskHistory.length;
    const replacementCount = context.learningPreference.replacementHistory.length;
    const tasks = Array.from({ length: count }, (_, index) => {
      const ability = focusAbilities[(priorCount + index) % focusAbilities.length];
      const mode = modes[(priorCount + index) % modes.length];
      const sequence = replacingTask
        ? 3 + Math.max(1, replacementCount + index)
        : Math.floor((priorCount + index) / focusAbilities.length) + 1;
      const draft = createDraft(
        context,
        ability,
        mode,
        sequence,
        replacingTask?.learningLevel,
      );

      return {
        agentVersion: "v0.3.0-role-agnostic" as const,
        taskId: createTaskId(context.currentStage.stageId, index + 1),
        profileId: context.userProfile.id,
        goalId: context.careerGoal.goalId,
        stageId: context.currentStage.stageId,
        ...draft,
        status: "pending" as const,
        generationSource: "mock" as const,
        generationMode: options.mode,
        createdAt: new Date(Date.now() + index).toISOString(),
        feedback: null,
        feedbackAnalysis: null,
        completionNote: null,
      };
    });

    const differentiated = priorCount === 0
      ? tasks.map((task, index) => {
          const ability = task.relatedAbilities[0] ?? "目标能力";
          const variants = [
            {
              title: `判断：用 20 分钟写清${ability}的使用边界`,
              learningContent: [
                `选一个${ability}会真正出场的工作场景`,
                "写出必须使用它的一个动作，以及不该使用它的一个边界",
                "给出一个今天就能交给别人检查的结果标准",
              ],
              practiceOutput: `一张${ability}判断卡：场景、动作、结果标准、风险边界。`,
              estimatedTime: "20分钟",
            },
            {
              title: `拆解：用 25 分钟还原一次${ability}真实案例`,
              learningContent: [
                "写下案例里的用户、约束和交付对象",
                `标出${ability}改变了哪一个决策`,
                "补一条你当时缺少、现在需要补上的信息",
              ],
              practiceOutput: `一份${ability}案例拆解：背景、决策、缺口、下一步。`,
              estimatedTime: "25分钟",
            },
            {
              title: `验证：用 30 分钟给${ability}定一个检查方法`,
              learningContent: [
                "选定一个已经做出的判断或方案",
                "写一个 30 分钟内能收集到的验证信号",
                "写明如果信号不对，你会改哪一步",
              ],
              practiceOutput: `一份${ability}验证记录：判断、信号、失败后的修改。`,
              estimatedTime: "30分钟",
            },
          ];
          const variant = variants[index % variants.length];
          return { ...task, ...variant };
        })
      : tasks;

    return { tasks: differentiated, source: "mock" };
  }
}

export const mockDailyTaskService = new MockDailyTaskService();
