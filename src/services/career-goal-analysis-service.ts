import { loadGrowthRoadmap } from "@/lib/career-session-storage";
import { createStableId } from "@/lib/career-model-utils";
import {
  GAP_DURATION_WEEKS,
  assessGrowthDuration,
  parseTargetDuration,
  targetDurationToDays,
} from "@/lib/growth-roadmap-planning";
import type {
  CareerGoalAnalysis,
  CareerGoalNarrativeBundle,
  FinancialPathAnalysis,
  PositioningTendency,
  TargetInsight,
  TimelinePace,
  TimelineRiskAnalysis,
  TimelineRiskLevel,
  TransferableSkillItem,
  TransferableSkillsAnalysis,
} from "@/types/career-goal-analysis";
import type { GrowthRoadmap, RoadmapDurationStatus } from "@/types/growth-roadmap";
import type { UserProfile } from "@/types/user-profile";

export interface CareerGoalAnalysisService {
  analyzeCareerGoal(userProfile: UserProfile): Promise<CareerGoalAnalysis>;
}

// ============================================================================
// 确定性分类：职业定位倾向。分类结果本身不能交给 LLM 判断，只有对应的解释文案
// （positioningExplanation）会交给 LLM 写。
// ============================================================================

interface PositioningRule {
  match: string;
  tendency: PositioningTendency;
  label: string;
}

const positioningRules: readonly PositioningRule[] = [
  { match: "50万以下", tendency: "entry", label: "基础执行定位" },
  { match: "50-100万", tendency: "core", label: "骨干/资深执行定位" },
  { match: "100-300万", tendency: "mid-senior", label: "中高级或具备专业深度定位" },
  { match: "300万以上", tendency: "senior-management", label: "高级管理/战略定位" },
];

function resolveFinancialPositioning(
  incomeExpectation: string | null,
): { tendency: PositioningTendency; label: string } {
  const matched = incomeExpectation
    ? positioningRules.find((rule) => incomeExpectation.includes(rule.match))
    : undefined;
  if (matched) return matched;
  return { tendency: "core", label: "阶段性定位" };
}

const CAREER_PATH_OPTIONS: FinancialPathAnalysis["paths"] = [
  {
    id: "career-growth",
    title: "职业成长路径",
    traits: ["风险相对较低", "依赖个人能力提升", "收入增长具有持续性"],
  },
  {
    id: "entrepreneurship",
    title: "创业经营路径",
    traits: ["收益上限较高", "依赖商业机会、资源和经营能力", "不确定性较高"],
  },
  {
    id: "investment",
    title: "投资资产路径",
    traits: ["依赖本金规模", "依赖投资能力", "与职业发展相对独立"],
  },
];

const FINANCIAL_PATH_CAVEAT =
  "以下路径判断基于通用职业发展经验总结，非精确测算，仅供参考。";

const CAREER_GOAL_ANALYSIS_DISCLAIMER =
  "本报告基于你提供的信息、当前市场环境及职业发展规律，评估你从当前背景切入或进阶 AI 产品经理的可行性与路径。职引可以帮你看清能力差距、制定成长路径，但不能保证获得 Offer。结果取决于你的持续学习和实际求职或转型过程。";

/**
 * 当前 DeepSeek 叙述生成流程的版本号。每次生成的 CareerGoalAnalysis 都会带上这个值；
 * /career-analysis 页面判断"是否可以直接读缓存"时会要求这个值跟当前版本一致，不一致
 * （包括老账号完全没有这个字段的情况）就视为无效缓存，重新触发一次真正的LLM生成。
 * 以后如果叙述生成的prompt/结构有不兼容的大改动，把这个值改掉即可让所有旧缓存失效。
 */
export const CAREER_GOAL_ANALYSIS_NARRATIVE_VERSION = "v2";

// ============================================================================
// 确定性分类：时间节奏与风险等级。两条路径：
// 1) 已存在成长路线 → 直接复用 GrowthRoadmap.durationAssessment，narrative 是
//    确定性文案（原样引用 riskMessage），不交给 LLM 改写，避免和 /growth-roadmap
//    页面自相矛盾。
// 2) 还没有成长路线 → 只算出 pace/riskLevel 这个分类结论，具体 narrative 交给
//    LLM 写，但 LLM 必须在这个结论范围内解释，不能自己得出不同结论。
// ============================================================================

interface RoadmapPaceRule {
  pace: TimelinePace;
  label: string;
  riskLevel: TimelineRiskLevel;
}

/**
 * 与 /growth-roadmap 页面的 durationPresentation 使用同一套定性文案，
 * 避免「时间目标风险分析」和「成长路线规划」对同一个目标周期给出相互矛盾的判断。
 */
const roadmapDurationPaceMap: Record<RoadmapDurationStatus, RoadmapPaceRule> = {
  too_short: { pace: "aggressive", label: "周期过短", riskLevel: "high" },
  aggressive: { pace: "tight", label: "节奏较紧", riskLevel: "high" },
  reasonable: { pace: "moderate", label: "周期合理", riskLevel: "low" },
  extended: { pace: "relaxed", label: "周期偏长（可接受）", riskLevel: "low" },
  too_long: { pace: "relaxed", label: "周期过长", riskLevel: "medium" },
};

function classifyTimelineFromRoadmap(growthRoadmap: GrowthRoadmap): {
  pace: TimelinePace;
  paceLabel: string;
  riskLevel: TimelineRiskLevel;
  narrative: string;
} {
  const { pace, label, riskLevel } =
    roadmapDurationPaceMap[growthRoadmap.durationAssessment.status];
  const narrative = `你在「成长路线规划」中确认的目标周期为 ${growthRoadmap.duration.selectedDays} 天。${growthRoadmap.durationAssessment.riskMessage}`;
  return { pace, paceLabel: label, riskLevel, narrative };
}

function classifyTimelineFromProfile(userProfile: UserProfile): {
  pace: TimelinePace;
  paceLabel: string;
  riskLevel: TimelineRiskLevel;
  narrative: string;
} {
  // 与成长路线同一套天数换算和 assessGrowthDuration。
  // 还没有 Gap 路线时，用 1 个 medium gap（21 天，建议区间 21–32 天）做预估，
  // 避免「半年偏紧」和「180 天过长」互相打架。路线生成后以路线上的真实区间为准。
  const duration = parseTargetDuration(userProfile.careerPreference.targetPeriod);
  const userDays = duration ? targetDurationToDays(duration) : null;
  const provisionalMinDays = GAP_DURATION_WEEKS.medium * 7;
  const assessment = assessGrowthDuration(userDays, provisionalMinDays);
  const mapped = roadmapDurationPaceMap[assessment.status];
  return {
    pace: mapped.pace,
    paceLabel: mapped.label,
    riskLevel: mapped.riskLevel,
    narrative: assessment.riskMessage,
  };
}

function classifyTimeline(
  userProfile: UserProfile,
  growthRoadmap: GrowthRoadmap | null,
): {
  pace: TimelinePace;
  paceLabel: string;
  riskLevel: TimelineRiskLevel;
  /** 已存在成长路线时才有值；没有路线时留给 LLM 生成。 */
  deterministicNarrative: string | null;
} {
  if (growthRoadmap) {
    const { narrative, ...rest } = classifyTimelineFromRoadmap(growthRoadmap);
    return { ...rest, deterministicNarrative: narrative };
  }
  const fromProfile = classifyTimelineFromProfile(userProfile);
  return {
    pace: fromProfile.pace,
    paceLabel: fromProfile.paceLabel,
    riskLevel: fromProfile.riskLevel,
    deterministicNarrative: fromProfile.narrative,
  };
}

/**
 * 供 /career-analysis 在“已存在成长路线”时对已缓存报告的模块3做本地校准。
 * 纯本地计算，不触发任何网络请求或 LLM 调用；不会覆盖已经由 LLM 生成的
 * 短期/中期建议文案，可用于避免报告缓存于成长路线生成之前、两处判断不一致。
 */
export function resolveTimelineRiskFromRoadmap(
  growthRoadmap: GrowthRoadmap,
): Pick<TimelineRiskAnalysis, "pace" | "paceLabel" | "riskLevel" | "narrative"> {
  return classifyTimelineFromRoadmap(growthRoadmap);
}

export function buildTimelineRiskWarnings(
  riskLevel: TimelineRiskLevel,
  paceLabel: string,
): string[] {
  if (riskLevel !== "high") return [];
  return [
    `目标周期节奏${paceLabel}，建议参考报告中的短期/中期建议分步推进。`,
  ];
}

// ============================================================================
// 确定性内容：模块1的 highlights（纯格式化用户已有回答，不是分析文案）、
// 模块4的能力迁移条目（直接引用 evidence 原文，不是生成内容）。
// ============================================================================

function buildTargetInsightHighlights(userProfile: UserProfile): string[] {
  const highlights: string[] = [];
  const { incomeExpectation, targetPeriod, interestDirections } =
    userProfile.careerPreference;

  if (incomeExpectation) {
    highlights.push(`希望5年内积累的资产/收入水平：${incomeExpectation}`);
  }
  if (targetPeriod) {
    const periodLabel =
      userProfile.careerState === "career-change"
        ? `希望完成转型的时间：${targetPeriod}`
        : userProfile.careerState === "job-seeking"
          ? `希望达成求职目标的时间：${targetPeriod}`
          : `希望达成目标的时间：${targetPeriod}`;
    highlights.push(periodLabel);
  }
  if (userProfile.currentRole) {
    highlights.push(`当前岗位/经历：${userProfile.currentRole}`);
  }
  if (interestDirections.length > 0) {
    highlights.push(
      `感兴趣或希望聚焦的方向：${interestDirections.slice(0, 3).join("、")}`,
    );
  }
  return highlights;
}

function buildTransferableSkillItems(
  userProfile: UserProfile,
): TransferableSkillItem[] {
  const items = userProfile.abilityTags.slice(0, 8).map((ability) => ({
    name: ability.name,
    source:
      ability.evidence[0] ??
      `来自你已有的${ability.category === "domain" ? "领域经验" : "职业经历"}`,
  }));
  const names = new Set(items.map((item) => item.name));
  const deduped =
    names.has("行业认知") && names.has("行业经验")
      ? items.filter((item) => item.name !== "行业经验")
      : items;
  return deduped.slice(0, 6);
}

const FOCUS_ONE_DIRECTION = /两个方向|聚焦一个|先选定一个方向|多个方向里/;

function alignSuggestionsWithClearGoal(
  suggestions: string[],
  targetDirectionStatus: string | null | undefined,
): string[] {
  if (targetDirectionStatus !== "明确目标") return suggestions;
  const kept = suggestions.filter((item) => !FOCUS_ONE_DIRECTION.test(item));
  const fillers = [
    "对照 AI 产品经理岗位补一条可展示证据",
    "把现有项目改写成需求分析案例",
    "列出切入该岗位还缺的两项能力",
  ];
  for (const filler of fillers) {
    if (kept.length >= 3) break;
    if (!kept.includes(filler)) kept.push(filler);
  }
  return kept.slice(0, 3);
}

function buildAbilityHighlightsForNarrative(
  userProfile: UserProfile,
): Array<{ name: string; category: string; level: number; evidence: string[] }> {
  return userProfile.abilityTags.slice(0, 6).map((ability) => ({
    name: ability.name,
    category: ability.category,
    level: ability.level,
    evidence: ability.evidence.slice(0, 2),
  }));
}

// ============================================================================
// LLM 文案生成：唯一允许调用 DeepSeek 的地方。失败时直接抛出，不做本地模板兜底
// ——调用方（analyzeCareerGoal）不吞掉这个异常，会一路传到 /career-analysis
// 页面，触发“报告生成失败 + 重新生成报告”的重试体验，而不是偷偷展示模板内容。
// ============================================================================

interface CareerGoalNarrativeRequestPayload {
  careerState: UserProfile["careerState"];
  targetDirectionStatus: string | null;
  currentRole: string | null;
  experienceLevel: UserProfile["experienceLevel"];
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

function readNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function readStringList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  return value.every((item) => typeof item === "string" && item.trim())
    ? (value as string[])
    : null;
}

/** 服务端已经做过严格校验；这里只做形状层面的轻量确认，保证类型安全。 */
function parseNarrativeBundleResponse(
  value: unknown,
): CareerGoalNarrativeBundle | null {
  if (!isRecord(value)) return null;
  const targetInsightSummary = readNonEmptyString(value.targetInsightSummary);
  const positioningExplanation = readNonEmptyString(value.positioningExplanation);
  const systemJudgement = readNonEmptyString(value.systemJudgement);
  const timelineNarrative = readNonEmptyString(value.timelineNarrative);
  const transferableSkillsNote = readNonEmptyString(value.transferableSkillsNote);
  const shortTermSuggestions = readStringList(value.shortTermSuggestions);
  const midTermSuggestions = readStringList(value.midTermSuggestions);

  if (
    !targetInsightSummary ||
    !positioningExplanation ||
    !systemJudgement ||
    !timelineNarrative ||
    !transferableSkillsNote ||
    !shortTermSuggestions ||
    !midTermSuggestions
  ) {
    return null;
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

async function requestCareerGoalNarrative(
  input: CareerGoalNarrativeRequestPayload,
): Promise<CareerGoalNarrativeBundle> {
  const response = await fetch("/api/career-goal-analysis/narrative", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    let message = "职业发展分析报告文案生成失败。";
    try {
      const payload = (await response.json()) as unknown;
      if (isRecord(payload) && typeof payload.message === "string") {
        message = payload.message;
      } else if (isRecord(payload) && typeof payload.error === "string") {
        message = payload.error;
      }
    } catch {
      // 忽略解析失败，使用默认提示。
    }
    throw new Error(message);
  }

  const payload = (await response.json()) as unknown;
  const bundle = isRecord(payload)
    ? parseNarrativeBundleResponse(payload.narrative)
    : null;
  if (!bundle) {
    throw new Error("职业发展分析报告文案格式无效。");
  }
  return bundle;
}

// ============================================================================
// 编排：确定性计算永远先完成，LLM 只负责把结论转写成给用户看的文案。
// 只在首次生成（或用户主动点“重新生成报告”）时调用一次；成功后由调用方持久化，
// 之后打开报告直接读缓存，不会重复触发 LLM。
// ============================================================================

export class DeterministicCareerGoalAnalysisService
  implements CareerGoalAnalysisService
{
  async analyzeCareerGoal(
    userProfile: UserProfile,
  ): Promise<CareerGoalAnalysis> {
    const growthRoadmap = loadGrowthRoadmap();
    const positioning = resolveFinancialPositioning(
      userProfile.careerPreference.incomeExpectation,
    );
    const classification = classifyTimeline(userProfile, growthRoadmap);
    const targetInsightHighlights = buildTargetInsightHighlights(userProfile);
    const transferableSkillItems = buildTransferableSkillItems(userProfile);
    const targetDirectionStatus =
      userProfile.careerPreference.targetDirectionStatus ?? null;

    const narrative = await requestCareerGoalNarrative({
      careerState: userProfile.careerState,
      targetDirectionStatus,
      currentRole: userProfile.currentRole,
      experienceLevel: userProfile.experienceLevel,
      yearsOfExperience: userProfile.yearsOfExperience,
      industryExperience: userProfile.industryExperience,
      interestDirections: userProfile.careerPreference.interestDirections,
      incomeExpectation: userProfile.careerPreference.incomeExpectation,
      targetPeriod: userProfile.careerPreference.targetPeriod,
      strengths: userProfile.strengths,
      weaknesses: userProfile.weaknesses,
      abilityHighlights: buildAbilityHighlightsForNarrative(userProfile),
      positioningTendency: positioning.tendency,
      positioningLabel: positioning.label,
      pace: classification.pace,
      paceLabel: classification.paceLabel,
      riskLevel: classification.riskLevel,
      recommendedRoleNames: ["AI产品经理"],
    });

    const timelineRiskAnalysis: TimelineRiskAnalysis = {
      pace: classification.pace,
      paceLabel: classification.paceLabel,
      riskLevel: classification.riskLevel,
      narrative: classification.deterministicNarrative ?? narrative.timelineNarrative,
      shortTermSuggestions: alignSuggestionsWithClearGoal(
        narrative.shortTermSuggestions,
        targetDirectionStatus,
      ),
      midTermSuggestions: alignSuggestionsWithClearGoal(
        narrative.midTermSuggestions,
        targetDirectionStatus,
      ),
    };

    const targetInsight: TargetInsight = {
      summary: narrative.targetInsightSummary,
      highlights: targetInsightHighlights,
    };

    const financialPathAnalysis: FinancialPathAnalysis = {
      positioningTendency: positioning.tendency,
      positioningLabel: positioning.label,
      positioningExplanation: narrative.positioningExplanation,
      paths: CAREER_PATH_OPTIONS,
      systemJudgement: narrative.systemJudgement,
      caveat: FINANCIAL_PATH_CAVEAT,
    };

    const transferableSkills: TransferableSkillsAnalysis = {
      items: transferableSkillItems,
      note: narrative.transferableSkillsNote,
    };

    return {
      analysisId: createStableId(
        "career-goal-analysis",
        `${userProfile.id}:${userProfile.updatedAt}`,
      ),
      profileId: userProfile.id,
      narrativeVersion: CAREER_GOAL_ANALYSIS_NARRATIVE_VERSION,
      careerState: userProfile.careerState,
      targetInsight,
      financialPathAnalysis,
      timelineRiskAnalysis,
      transferableSkills,
      recommendedCareerPaths: [],
      riskWarnings: buildTimelineRiskWarnings(
        classification.riskLevel,
        classification.paceLabel,
      ),
      disclaimer: CAREER_GOAL_ANALYSIS_DISCLAIMER,
      createdAt: new Date().toISOString(),
    };
  }
}

export const deterministicCareerGoalAnalysisService =
  new DeterministicCareerGoalAnalysisService();
