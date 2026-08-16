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
  const isLLM = ability === "LLM基础理解";
  const isAIProductDesign = ability === "AI产品设计";
  const learningLevel = forcedLearningLevel ?? getTaskLearningLevel(context, ability);

  if (isLLM) {
    if (learningLevel === 0) {
      if (sequence > 3) {
        const extensionVariant = (sequence - 4) % 3;
        const extensionRound = Math.floor((sequence - 4) / 3) + 1;
        const extensionSuffix = extensionRound > 1 ? ` · 第${extensionRound}轮` : "";
        const extension = extensionVariant === 0
          ? {
              title: "用生活化例子解释 AI 与大模型",
              description: "把抽象概念转换为日常语言，检验自己是否真正建立了基础认知。",
              objective: "能够面向非技术用户清晰解释 AI、生成式 AI 和大模型。",
              learningContent: [
                "选择一个传统软件功能和一个生成式 AI 功能",
                "分别说明它们接收什么输入、产生什么输出",
                "用一个生活类比解释大模型的作用与限制",
              ],
              practiceOutput: "一份不超过 300 字的通俗解释，包含两个产品例子和一个生活类比。",
              verification: "解释不依赖技术术语，并明确指出大模型可能产生错误。",
            }
          : extensionVariant === 1
            ? {
                title: "观察一个 AI 产品的输入与输出",
                description: "实际体验一个简单 AI 功能，记录用户输入、模型输出和结果变化。",
                objective: "通过观察真实交互，加深对 AI 产品工作流程的基础理解。",
                learningContent: [
                  "记录用户输入中包含的目标与背景",
                  "观察 AI 输出如何随输入变化",
                  "识别一个有效结果和一个不可靠结果",
                ],
                practiceOutput: "一张体验记录卡，包含两次输入、两次输出和一条可靠性判断。",
                verification: "必须说明输入变化如何影响输出，并指出至少一个风险。",
              }
            : {
                title: "为 AI 使用场景制作风险检查清单",
                description: "围绕准确性、隐私和人工兜底，制作一份入门级场景检查清单。",
                objective: "巩固 AI 能力边界认知，避免在不适合的场景中盲目使用大模型。",
                learningContent: [
                  "结果错误会给用户带来什么影响",
                  "输入内容是否包含隐私或敏感信息",
                  "是否需要人工审核、引用来源或降级方案",
                ],
                practiceOutput: "一份包含 6 个判断问题的 AI 场景风险检查清单。",
                verification: "清单必须覆盖准确性、隐私和人工兜底三类风险。",
              };

        return {
          title: `${extension.title}${extensionSuffix}`,
          description: extension.description,
          learningLevel,
          objective: extension.objective,
          learningContent: extension.learningContent,
          practiceOutput: extension.practiceOutput,
          taskType: "practice",
          learningMode: mode,
          relatedAbilities: [ability],
          relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
          recommendationReason: `${commonReason}用户已更换原任务，因此提供另一种 L0 基础练习；保持同一阶段，不推断更换原因。`,
          estimatedTime: "25分钟",
          verification: extension.verification,
        };
      }

      if (sequence % 3 === 2) {
        return {
          title: "理解 AI 产品如何使用生成式 AI",
          description:
            "通过常见产品例子，理解生成式 AI 在产品中承担的角色，以及它与普通软件功能的区别。",
          learningLevel,
          objective: "建立 AI 产品分类认知，避免把所有智能功能都当作大模型能力。",
          learningContent: [
            "AI 产品中的用户输入、模型处理和结果输出",
            "内容生成、智能问答和信息总结分别解决什么问题",
            "普通规则功能与生成式 AI 功能的核心差异",
          ],
          practiceOutput:
            "一张 AI 产品理解卡：选择 3 个产品功能，标出用户输入、AI 输出和用户价值。",
          taskType: "learning",
          learningMode: mode,
          relatedAbilities: [ability],
          relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
          recommendationReason: `${commonReason}完成基础概念入门后，先理解 AI 如何进入产品流程，不提前进入 Prompt 或 Agent。`,
          estimatedTime: "25分钟",
          verification:
            "至少分析 3 个产品功能，并能说明 AI 在每个流程中的具体作用。",
        };
      }

      if (sequence % 3 === 0) {
        return {
          title: "识别大模型适合与不适合的产品场景",
          description:
            "从生成能力、准确性风险与人工兜底三个角度，判断一个场景是否适合使用大模型。",
          learningLevel,
          objective: "形成最基础的 AI 场景判断能力，为后续理解 LLM 工作方式做准备。",
          learningContent: [
            "大模型擅长的开放式生成与语言理解场景",
            "幻觉、隐私和结果不可控带来的产品风险",
            "什么时候应采用规则、人工审核或非 AI 方案",
          ],
          practiceOutput:
            "一份场景清单：列出 3 个适合和 2 个不适合直接使用大模型的场景，并说明理由。",
          taskType: "reflection",
          learningMode: mode,
          relatedAbilities: [ability],
          relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
          recommendationReason: `${commonReason}先完成 L0 场景判断，再根据任务证据决定是否进入 L1 核心概念理解。`,
          estimatedTime: "30分钟",
          verification:
            "每个场景都包含用户问题、使用或不使用大模型的理由，以及至少一个风险判断。",
        };
      }

      return {
        title: "了解生成式 AI 和大模型基础概念",
        description:
          "从零区分人工智能、机器学习、生成式 AI 与大模型，建立进入 AI 产品学习前的共同语言。",
        learningLevel,
        objective: "建立 AI 产品经理所需的最小 AI 基础认知，不带技术前置假设。",
        learningContent: [
          "人工智能、机器学习和生成式 AI 分别是什么",
          "大模型为什么能够生成文字、图片或代码",
          "大模型常见应用、能力限制与幻觉风险",
        ],
        practiceOutput:
          "一张基础概念卡：用自己的话解释生成式 AI、大模型和幻觉，并各举一个产品例子。",
        taskType: "learning",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}当前画像没有可靠 AI 基础证据，因此先建立基础认知，禁止直接进入 Transformer、Prompt 或项目设计。`,
        estimatedTime: "25分钟",
        verification:
          "能够不用术语堆砌地解释 3 个基础概念，并分别给出一个正确例子。",
      };
    }

    if (learningLevel === 1) {
      return {
        title: `完成一次 Prompt 基础练习${sequenceLabel}`,
        description:
          "用同一个产品工作问题，对比普通提问与包含目标、背景和输出格式的结构化提问。",
        learningLevel,
        objective: "理解 Prompt 的基本组成，并能写出清晰、可执行的基础提示词。",
        learningContent: [
          "Prompt 中的目标、背景、约束和输出格式",
          "模糊提问为什么容易产生不可控结果",
          "如何通过一次对比判断提示词是否更有效",
        ],
        practiceOutput:
          "一个产品工作场景的两版 Prompt，以及两版输出的简单对比。",
        taskType: "practice",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}已经完成 AI 基础认知与能力边界判断，可以进入最小 Prompt 应用，但不直接设计 Agent。`,
        estimatedTime: "30分钟",
        verification:
          "提交两版 Prompt，并指出结构化版本至少两个可观察的改进点。",
      };
    }

    if (learningLevel === 2) {
      return {
        title: `理解 Agent 的基本工作方式${sequenceLabel}`,
        description:
          "从一个简单任务出发，理解 Agent 如何围绕目标进行判断、调用工具并检查结果。",
        learningLevel,
        objective: "区分聊天机器人与 Agent，建立 Agent 工作流的基础认知。",
        learningContent: [
          "Agent 的目标、步骤、工具和结果检查",
          "聊天式回答与自主执行任务的区别",
          "什么时候不应该使用 Agent",
        ],
        practiceOutput:
          "一张简单 Agent 流程图，标出目标、判断、工具调用和结果检查。",
        taskType: "learning",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}完成 Prompt 基础后，再理解 Agent 如何组织任务；当前只理解工作方式，不要求复杂方案。`,
        estimatedTime: "35分钟",
        verification: "流程图至少包含目标、两个执行步骤、一次工具调用和结果检查。",
      };
    }

    if (learningLevel === 3) {
      return {
        title: `完成一个 AI 产品功能设计练习${sequenceLabel}`,
        description:
          "围绕一个明确用户问题，设计一个包含输入、AI处理、结果反馈与异常兜底的最小产品功能。",
        learningLevel,
        objective: "把基础认知、能力边界、Prompt 与 Agent 理解组合为 AI 产品设计能力。",
        learningContent: [
          "定义用户问题和产品目标",
          "设计输入、AI处理与结果反馈流程",
          "补充模型失败、低置信度和人工兜底",
        ],
        practiceOutput:
          "一页 AI 产品功能方案，包含用户场景、流程、能力边界和兜底。",
        taskType: "practice",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}已有基础认知、Prompt 和 Agent 前置理解，现在进入受控的产品设计练习。`,
        estimatedTime: "45分钟",
        verification: "方案必须包含明确用户问题、完整主流程和至少两个失败兜底。",
      };
    }

    return {
      title: `完成一个可展示的 AI 产品实践项目${sequenceLabel}`,
      description:
        "把前序能力整合为一个可以演示、验证和复盘的 AI 产品最小项目。",
      learningLevel,
      objective: "形成能够证明 AI 产品设计与实践能力的职业作品。",
      learningContent: [
        "定义用户问题、目标、范围和成功标准",
        "完成核心交互、模型或 Agent 工作流",
        "设计评估方法、失败兜底与项目复盘",
      ],
      practiceOutput:
        "一个 AI 产品项目说明或原型，包含流程、能力边界、验证结果和复盘。",
      taskType: "practice",
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
      recommendationReason: `${commonReason}已有前置能力证据，才进入 L4 项目实践。`,
      estimatedTime: "60分钟",
      verification:
        "方案必须包含完整工作流、至少 2 个失败场景及可衡量的效果指标。",
    };

  }

  if (isAIProductDesign) {
    if (learningLevel === 0) {
      return {
        title: `认识 AI 产品的基本组成${sequenceLabel}`,
        description: "从一个常见 AI 功能出发，理解用户问题、模型能力、交互反馈和风险兜底四个基本组成。",
        learningLevel,
        objective: "建立 AI 产品设计前的基础产品认知，不直接要求编写 PRD。",
        learningContent: [
          "用户为什么需要这个 AI 功能",
          "模型在流程中负责什么、不负责什么",
          "用户如何判断结果是否可信",
        ],
        practiceOutput: "一张 AI 产品组成卡，标出用户问题、AI 作用、结果反馈和风险。",
        taskType: "learning",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}当前缺少 AI 产品设计基础证据，因此先认识产品组成，不直接进入 PRD 或 Agent 方案。`,
        estimatedTime: "25分钟",
        verification: "能够用一个真实产品例子解释四个基本组成。",
      };
    }

    if (learningLevel === 1) {
      return {
        title: `拆解一个入门 AI 产品功能${sequenceLabel}`,
        description: "选择一个熟悉的 AI 功能，梳理它解决的问题、输入输出和用户反馈方式。",
        learningLevel,
        objective: "从使用体验进入 AI 产品理解，形成基础拆解能力。",
        learningContent: [
          "还原用户使用前后的完整流程",
          "标出模型输入、输出与关键交互",
          "识别一个体验问题或风险",
        ],
        practiceOutput: "一页入门功能拆解，包含用户问题、流程、AI作用和改进建议。",
        taskType: "learning",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}已具备基础组成认知，下一步通过简单案例理解 AI 产品，不要求完整设计。`,
        estimatedTime: "30分钟",
        verification: "拆解必须包含完整主流程和至少一个有依据的改进点。",
      };
    }

    if (learningLevel === 2) {
      return {
        title: `判断一个 AI 功能的能力边界${sequenceLabel}`,
        description: "围绕一个产品场景，判断模型可完成、需限制和必须人工兜底的部分。",
        learningLevel,
        objective: "在开始设计前，建立模型能力边界和风险意识。",
        learningContent: [
          "区分可接受错误与不可接受风险",
          "识别幻觉、隐私和结果不稳定问题",
          "设计规则限制、人工审核或降级方案",
        ],
        practiceOutput: "一张能力边界表，包含可做、不可直接做和兜底方式。",
        taskType: "reflection",
        learningMode: mode,
        relatedAbilities: [ability],
        relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
        recommendationReason: `${commonReason}先确认 AI 能力边界，再进入产品设计实践，避免方案脱离真实能力。`,
        estimatedTime: "35分钟",
        verification: "至少列出两个模型风险及对应兜底方式。",
      };
    }

    const isCase = mode === "case-study";
    return {
      title: isCase
        ? `拆解一份 AI 产品 PRD${sequenceLabel}`
        : mode === "qa"
          ? `完成 AI 产品设计决策问答${sequenceLabel}`
          : `设计一个 AI 功能 PRD 片段${sequenceLabel}`,
      description: isCase
        ? "从用户问题、模型能力、交互反馈和评估指标四个层面拆解一份 AI 产品方案。"
        : "围绕一个真实业务场景，完成从问题定义到 AI 方案与评估指标的最小设计。",
      learningLevel,
      objective: "建立从用户问题到可验证 AI 产品方案的设计能力。",
      learningContent: [
        "区分用户问题、业务目标与模型任务",
        "设计输入、输出、异常和用户反馈闭环",
        "定义效果、体验与风险三类评估指标",
      ],
      practiceOutput: isCase
        ? "一份四层 AI PRD 拆解卡。"
        : "一页 AI 功能 PRD，包含场景、流程、异常处理和指标。",
      taskType: mode === "qa" ? "learning" : "practice",
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
      recommendationReason: `${commonReason}该任务直接对应目标岗位的方案设计职责，并形成可检查的 PRD 证据。`,
      estimatedTime: mode === "qa" ? "30分钟" : "50分钟",
      verification: "产出必须同时说明用户价值、模型职责、失败兜底和衡量指标。",
    };
  }

  if (mode === "qa") {
    return {
      title: `完成${ability}岗位情境问答${sequenceLabel}`,
      description: `围绕${context.careerGoal.roleName}的真实工作情境，回答${ability}的判断与决策问题。`,
      learningLevel,
      objective: `识别并补齐${ability}的关键认知盲点。`,
      learningContent: [
        `明确${ability}在目标岗位中的评价标准`,
        "分析一个常见工作情境中的关键决策",
        "用自己的语言解释方法、边界与常见错误",
      ],
      practiceOutput: `一份包含 3 个情境答案与 1 个待补知识点的${ability}自测记录。`,
      taskType: "learning",
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
      recommendationReason: `${commonReason}先通过问答确认真实理解，避免直接进入超出当前阶段的任务。`,
      estimatedTime: "25分钟",
      verification: `至少回答 3 个${ability}情境问题，每个答案都包含判断依据。`,
    };
  }

  if (mode === "case-study") {
    return {
      title: `拆解一个${context.careerGoal.roleName}的${ability}案例${sequenceLabel}`,
      description: `选择一个与${context.careerGoal.roleName}相关的案例，从问题、方案和结果三个层面完成拆解。`,
      learningLevel,
      objective: `把${ability}的方法迁移到目标岗位真实场景。`,
      learningContent: [
        "还原案例的问题背景与约束",
        `识别${ability}相关的关键决策`,
        "评价方案结果并提出一个改进方向",
      ],
      practiceOutput: `一份${ability}案例拆解卡，包含问题、决策、结果和改进。`,
      taskType: "practice",
      learningMode: mode,
      relatedAbilities: [ability],
      relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
      recommendationReason: `${commonReason}案例拆解可以把概念连接到真实职业场景。`,
      estimatedTime: "40分钟",
      verification: "形成包含问题、关键决策、结果和个人判断的四段式案例笔记。",
    };
  }

  return {
    title: `完成${ability}真实场景方案${sequenceLabel}`,
    description: `选取${context.careerGoal.roleName}的一项真实职责，运用${ability}完成一个可检查的最小方案。`,
    learningLevel,
    objective: `形成能够证明${ability}可被独立应用的职业证据。`,
    learningContent: [
      "定义场景目标、用户与限制条件",
      `运用${ability}完成关键分析和决策`,
      "复盘结果、风险与下一次改进点",
    ],
    practiceOutput: `一页${ability}场景方案，可直接沉淀为职业作品素材。`,
    taskType: "practice",
    learningMode: mode,
    relatedAbilities: [ability],
    relatedGaps: gap?.gapLevel && gap.gapLevel !== "none" ? [ability] : [],
    recommendationReason: `${commonReason}实践任务能补充能力证据，并验证是否可以独立应用。`,
    estimatedTime: "45分钟",
    verification: `产出必须包含目标、分析过程、关键决策、结果标准和一个复盘结论。`,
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
        agentVersion: "v0.2.2-product-sequence" as const,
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

    return { tasks, source: "mock" };
  }
}

export const mockDailyTaskService = new MockDailyTaskService();
