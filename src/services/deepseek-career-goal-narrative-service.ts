import "server-only";

import type { AIProvider } from "@/providers/ai-provider";
import { aiGatewayProvider } from "@/services/ai-gateway";
import type {
  CareerGoalNarrativeBundle,
  PositioningTendency,
  TimelinePace,
  TimelineRiskLevel,
} from "@/types/career-goal-analysis";
import type { CareerState } from "@/types/career-state";
import type { ExperienceLevel } from "@/types/user-profile";

/** DeepSeek 只解释确定性结论，这里是它唯一允许看到的输入契约。 */
export interface CareerGoalNarrativeRequestInput {
  careerState: CareerState;
  targetDirectionStatus: string | null;
  currentRole: string | null;
  experienceLevel: ExperienceLevel;
  yearsOfExperience: number | null;
  industryExperience: string[];
  interestDirections: string[];
  incomeExpectation: string | null;
  targetPeriod: string | null;
  strengths: string[];
  weaknesses: string[];
  abilityHighlights: Array<{
    name: string;
    category: string;
    level: number;
    evidence: string[];
  }>;
  positioningTendency: PositioningTendency;
  positioningLabel: string;
  pace: TimelinePace;
  paceLabel: string;
  riskLevel: TimelineRiskLevel;
  recommendedRoleNames: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && Array.from(text).length <= maxLength ? text : null;
}

function readSuggestionList(value: unknown, itemMaxLength: number): string[] | null {
  if (!Array.isArray(value) || value.length < 2 || value.length > 4) return null;
  const items: string[] = [];
  for (const item of value) {
    const text = readText(item, itemMaxLength);
    if (!text) return null;
    items.push(text);
  }
  return items;
}

/** 全部字段一次性校验；任何一个字段不合规都视为本次生成失败，绝不用部分结果拼凑。 */
function parseNarrativeBundle(value: unknown): CareerGoalNarrativeBundle {
  if (!isRecord(value)) {
    throw new Error("Career Goal Narrative Agent 返回结构无效。");
  }

  const forbiddenFields = new Set([
    "positioningTendency",
    "pace",
    "riskLevel",
    "matchScore",
  ]);
  if (Object.keys(value).some((key) => forbiddenFields.has(key))) {
    throw new Error(
      "Career Goal Narrative Agent 试图覆盖确定性字段，已拒绝本次结果。",
    );
  }

  const targetInsightSummary = readText(value.targetInsightSummary, 100);
  const positioningExplanation = readText(value.positioningExplanation, 260);
  const systemJudgement = readText(value.systemJudgement, 160);
  const timelineNarrative = readText(value.timelineNarrative, 140);
  const transferableSkillsNote = readText(value.transferableSkillsNote, 120);
  const shortTermSuggestions = readSuggestionList(value.shortTermSuggestions, 26);
  const midTermSuggestions = readSuggestionList(value.midTermSuggestions, 26);

  if (
    !targetInsightSummary ||
    !positioningExplanation ||
    !systemJudgement ||
    !timelineNarrative ||
    !transferableSkillsNote ||
    !shortTermSuggestions ||
    !midTermSuggestions
  ) {
    throw new Error("Career Goal Narrative Agent 返回内容不完整或超出长度限制。");
  }

  return {
    targetInsightSummary,
    positioningExplanation,
    systemJudgement,
    timelineNarrative,
    shortTermSuggestions,
    midTermSuggestions,
    transferableSkillsNote,
  };
}

/**
 * targetInsightSummary 只应该谈 targetPeriod，不该谈 incomeExpectation 的金额。
 * 提示词已经明确约束，但仍用一层数字重叠检测兜底：一旦 LLM 又把收入目标里的数字
 * （如“50-100”“300”）写进了这句话，直接判失败，交给上层重新生成，而不是让一句
 * 事实错误的文案悄悄进入报告。
 */
function assertSummaryDoesNotLeakIncomeFigures(
  summary: string,
  incomeExpectation: string | null,
): void {
  if (!incomeExpectation) return;
  const incomeNumberTokens = (incomeExpectation.match(/\d+(?:[-–—]\d+)?/g) ?? []).filter(
    (token) => token.length >= 2,
  );
  const leaked = incomeNumberTokens.some((token) => summary.includes(token));
  if (leaked) {
    throw new Error(
      "Career Goal Narrative Agent 在 targetInsightSummary 中混入了收入目标金额，已拒绝本次结果。",
    );
  }
}

/**
 * targetInsightSummary 讲的是用户当前/近期的求职这件事，positioningLabel 是根据长期
 * 收入目标反推出来的分类，两者时间尺度不同。一旦 positioningLabel 被写进这句近期总结，
 * 就会读成"系统在断言用户现在就是这个定位"，尤其目标本身不现实时会显得系统在瞎推。
 * 同样用一层字符串包含检测兜底，而不是只靠提示词。
 */
function assertSummaryDoesNotLeakPositioningLabel(
  summary: string,
  positioningLabel: string,
): void {
  if (!positioningLabel) return;
  if (summary.includes(positioningLabel)) {
    throw new Error(
      "Career Goal Narrative Agent 在 targetInsightSummary 中混入了 positioningLabel，已拒绝本次结果。",
    );
  }
}

export class DeepSeekCareerGoalNarrativeService {
  constructor(private readonly provider: AIProvider = aiGatewayProvider) {}

  async generateNarrative(
    input: CareerGoalNarrativeRequestInput,
  ): Promise<CareerGoalNarrativeBundle> {
    const output = await this.provider.generateJson({
      systemPrompt: [
        "你是职引（职引 - AI产品经理成长教练）的职业发展分析报告文案 Agent。",
        "报告语境是评估用户当前背景切入或进阶 AI 产品经理的可行性与路径，不是泛职业方向推荐。确定性算法已经完成职业定位分类（positioningTendency）和时间节奏与风险等级（pace/riskLevel），你只负责转写成自然语言，不能重新判断或输出与给定结论矛盾的内容。",
        "careerState 为 career-change 时，全文用「转型」，禁止出现「求职」。careerState 为 job-seeking 时可以用「求职」。其他状态不要把用户说成正在求职。",
        "若 targetDirectionStatus 为「明确目标」，shortTermSuggestions 和 midTermSuggestions 禁止建议用户在两个方向里聚焦一个、先选定方向或再做方向选择。",
        "riskLevel 已经确定，你的 timelineNarrative 和两组建议的语气必须与之一致：riskLevel=high 时不能写“时间很充分”一类的话，riskLevel=low 时也不要制造不必要的紧迫感。",
        "不得虚构用户没有提供的经历、公司、项目、数据或岗位；不使用“一定”“必然”“保证”等承诺性措辞。",
        "只使用输入中给出的事实作为素材，能力亮点素材（abilityHighlights）如果为空，就不要编造具体项目细节。",
        "targetInsightSummary 是报告开头的一句话总结，不超过100字，围绕用户当前切入或进阶 AI 产品经理这件事：careerState、targetPeriod、pace/riskLevel。career-change 写转型周期，job-seeking 写求职周期，不要混用。",
        "targetInsightSummary 里绝对不能出现 incomeExpectation 的任何数字，也绝对不能出现 positioningLabel（如“高级管理/战略定位”）——positioningLabel 是根据用户5年尺度的长期收入目标反推出来的分类，跟“用户现在处于什么阶段、正在找什么工作”是两件不同的事，一旦写进这句关于近期求职的总结里，会让人误以为系统在断言用户当前就是这个定位，尤其当目标本身不现实时会显得系统在瞎推，是逻辑错误。",
        "错误示范（禁止出现类似写法）：“你的目标是在1个月内完成求职，定位为高级管理/战略方向”——把近期求职周期和长期收入目标对应的定位标签混在了一句话里，这是逻辑错误。",
        "正确的句式参考：“你的目标是在{targetPeriod}内完成求职，节奏{对应pace的说法}，风险{对应riskLevel的说法}。”这句话里不能出现任何金额数字，也不能出现 positioningLabel。",
        "positioningExplanation 要把“为什么给出 positioningLabel 这个定位标签”的完整推理过程用大白话讲清楚，按顺序覆盖：①用户当前的经验/角色水平（experienceLevel、yearsOfExperience、currentRole）；②incomeExpectation 这个长期（5年尺度）目标通常对应什么样的岗位或薪资带，也就是 positioningLabel；③到那个岗位/薪资带通常需要什么能力积累；④明确点出这是一个长期目标，跟 targetPeriod（求职周期）不是同一个时间尺度，不能拿“求职周期很短”去质疑这个长期目标本身，但如果 positioningTendency 是 mid-senior 或 senior-management，要明确说清楚这种定位通常不可能靠短期跳槽或空降达成，需要长期积累；如果是 entry 或 core，可以说明按部就班积累就有机会，不必用“空降”这类夸张说法；⑤收敛到具体建议：推荐走职业成长路径（长期通过跳槽、晋升提升职级和薪资包，或积累股权激励等方式）来逐步达成这个长期目标。全程要讲清楚这是“这个收入目标通常对应的定位”，不是在断言用户现在就是这个定位。不超过260字。",
        "systemJudgement 只说明职引当前能提供哪些支持（评估切入 AI 产品经理的可行性、分析能力差距、制定学习路线），以及创业或投资类目标现阶段帮不上什么，不超过160字。",
        "timelineNarrative 结合目标周期和给定的节奏/风险结论给出解读和建议方向，不超过140字。",
        "shortTermSuggestions 和 midTermSuggestions 各给3条具体可执行的建议，每条不超过26字，要结合用户的职业状态、经验水平和能力亮点，不要写成放之四海皆准的套话。",
        "transferableSkillsNote 说明这些能力亮点对切入或进阶 AI 产品经理的意义，不超过120字；如果没有能力亮点素材，就如实说明当前证据较少，建议后续用简历补充。不要再推荐多个职业方向。",
        "使用准确、克制、可追溯的中文。",
        "只输出 JSON：{\"targetInsightSummary\":\"\",\"positioningExplanation\":\"\",\"systemJudgement\":\"\",\"timelineNarrative\":\"\",\"shortTermSuggestions\":[\"\",\"\",\"\"],\"midTermSuggestions\":[\"\",\"\",\"\"],\"transferableSkillsNote\":\"\"}，不要输出 positioningTendency、pace、riskLevel、matchScore 等确定性字段。",
      ].join("\n"),
      userPrompt: JSON.stringify(input),
      temperature: 0.4,
      maxTokens: 2_200,
    });

    const bundle = parseNarrativeBundle(output);
    assertSummaryDoesNotLeakIncomeFigures(bundle.targetInsightSummary, input.incomeExpectation);
    assertSummaryDoesNotLeakPositioningLabel(bundle.targetInsightSummary, input.positioningLabel);
    return bundle;
  }
}

export const deepSeekCareerGoalNarrativeService =
  new DeepSeekCareerGoalNarrativeService();
