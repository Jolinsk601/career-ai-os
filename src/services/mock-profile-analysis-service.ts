import { careerStateDefinitions } from "../data/career-states";
import {
  createStableId,
  getExperienceLevel,
  toAbilityLevel,
  uniqueStrings,
} from "../lib/career-model-utils";
import type { AbilityCategory, AbilityTag } from "../types/ability";
import type {
  CareerAnswerValue,
  ProfileAnalysisInput,
} from "../types/career-analysis";
import type { CareerState } from "../types/career-state";
import type {
  CareerPreference,
  ExperienceLevel,
  UserProfile,
} from "../types/user-profile";

import type { ProfileAnalysisService } from "./profile-analysis-service";

interface AbilityInferenceRule {
  name: string;
  category: AbilityCategory;
  keywords: readonly string[];
}

interface IndustryInferenceRule {
  name: string;
  keywords: readonly string[];
}

const expectedAnswerCounts: Record<CareerState, number> = {
  "job-seeking": 8,
  "career-change": 7,
  "career-growth": 7,
  exploring: 6,
};

const abilityInferenceRules: readonly AbilityInferenceRule[] = [
  { name: "需求分析", category: "domain", keywords: ["需求", "产品", "用户研究"] },
  { name: "数据分析", category: "domain", keywords: ["数据", "分析", "指标", "excel"] },
  { name: "SQL", category: "tool", keywords: ["sql", "数据库"] },
  { name: "用户理解", category: "domain", keywords: ["用户", "运营", "调研", "用户洞察"] },
  { name: "项目管理", category: "leadership", keywords: ["项目", "项目管理", "统筹"] },
  { name: "沟通协调", category: "transferable", keywords: ["沟通", "协调", "协作", "团队"] },
  { name: "结构化思考", category: "transferable", keywords: ["逻辑", "结构", "拆解"] },
  { name: "执行推进", category: "transferable", keywords: ["执行", "推进", "落地"] },
  { name: "商业理解", category: "domain", keywords: ["商业", "业务", "经营"] },
  { name: "销售能力", category: "domain", keywords: ["销售", "客户", "成交"] },
  {
    name: "管理能力",
    category: "leadership",
    keywords: ["团队管理", "人员管理", "带团队", "管理能力"],
  },
  { name: "沟通表达", category: "transferable", keywords: ["表达", "演讲", "汇报"] },
  { name: "行业认知", category: "domain", keywords: ["行业经验", "行业认知", "行业深度"] },
];

const fallbackAbilityNames: Record<CareerState, readonly string[]> = {
  "job-seeking": ["沟通协调", "执行推进"],
  "career-change": ["结构化思考", "沟通协调"],
  "career-growth": ["项目管理", "执行推进"],
  exploring: ["用户理解", "结构化思考"],
};

const industryInferenceRules: readonly IndustryInferenceRule[] = [
  { name: "互联网", keywords: ["互联网", "产品经理", "用户运营", "增长运营"] },
  { name: "电子商务", keywords: ["电商", "电子商务", "店铺运营"] },
  { name: "教育", keywords: ["教育", "培训", "教研", "教师"] },
  { name: "金融", keywords: ["金融", "银行", "证券", "保险"] },
  { name: "制造业", keywords: ["制造", "工厂", "供应链", "生产"] },
  { name: "医疗健康", keywords: ["医疗", "医药", "健康", "医院"] },
  { name: "零售", keywords: ["零售", "门店", "快消"] },
  { name: "企业服务", keywords: ["企业服务", "saas", "to b", "tob"] },
  { name: "广告与市场", keywords: ["广告", "市场营销", "品牌"] },
];

function answerValueToStrings(value: CareerAnswerValue): string[] {
  if (Array.isArray(value)) return value;
  if (value === null || value === false) return [];
  return [String(value)];
}

function getAnswerStrings(
  input: ProfileAnalysisInput,
  questionIds: readonly string[],
): string[] {
  return input.answers
    .filter((answer) => questionIds.includes(answer.questionId))
    .flatMap((answer) => answerValueToStrings(answer.value));
}

function splitStructuredText(value: string | undefined): string[] {
  if (!value) return [];

  return value
    .split(/[、，,；;\/|\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function collectSourceText(input: ProfileAnalysisInput): string {
  return [
    input.currentRole,
    input.previousRole,
    input.experienceHistory,
    input.industryExperience,
    input.representativeAchievement,
    ...(input.transferableAbility ?? []),
    ...(input.selfReportedSkills ?? []),
    ...(input.strengths ?? []),
    ...input.answers.flatMap((answer) => answerValueToStrings(answer.value)),
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .toLocaleLowerCase();
}

function collectAbilityEvidenceText(input: ProfileAnalysisInput): string {
  const evidenceQuestionIds = [
    "explore_experience",
    "transition_current_role",
    "transition_transferable_ability",
    "growth_current_role",
    "growth_achievement",
    "unemployed_previous_role",
    "unemployed_transferable_ability",
  ];

  return [
    input.currentRole,
    input.previousRole,
    input.experienceHistory,
    input.representativeAchievement,
    ...(input.transferableAbility ?? []),
    ...(input.selfReportedSkills ?? []),
    ...(input.strengths ?? []),
    ...getAnswerStrings(input, evidenceQuestionIds),
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ")
    .toLocaleLowerCase();
}

function getCareerStateLabel(state: CareerState): string {
  return (
    careerStateDefinitions.find((definition) => definition.id === state)?.label ??
    "正在探索职业方向"
  );
}

function inferYearsOfExperience(input: ProfileAnalysisInput): number | null {
  if (input.yearsOfExperience !== undefined) return input.yearsOfExperience;

  const experienceRange = input.previousExperienceYears;
  if (experienceRange === "不足1年") return 0.5;
  if (experienceRange === "1-3年") return 2;
  if (experienceRange === "3-5年") return 4;
  if (experienceRange === "5年以上") return 5;

  const experienceText = [
    input.currentRole,
    input.previousRole,
    input.experienceHistory,
  ]
    .filter(Boolean)
    .join(" ");
  const yearMatch = experienceText.match(/(\d+(?:\.\d+)?)\s*年/);

  return yearMatch ? Number(yearMatch[1]) : null;
}

function inferExperienceLevel(
  input: ProfileAnalysisInput,
  yearsOfExperience: number | null,
): ExperienceLevel {
  if (yearsOfExperience !== null) return getExperienceLevel(yearsOfExperience);

  const careerLevel = getAnswerStrings(input, ["growth_level"]).join(" ");
  if (careerLevel.includes("初级")) return "junior";
  if (careerLevel.includes("独立负责") || careerLevel.includes("中级")) {
    return "mid";
  }
  if (careerLevel.includes("高级") || careerLevel.includes("管理")) {
    return "senior";
  }

  return "unknown";
}

function inferIndustryExperience(input: ProfileAnalysisInput): string[] {
  const sourceText = collectSourceText(input);
  const directIndustries = splitStructuredText(input.industryExperience);
  const inferredIndustries = industryInferenceRules
    .filter((rule) =>
      rule.keywords.some((keyword) => sourceText.includes(keyword.toLocaleLowerCase())),
    )
    .map((rule) => rule.name);

  return uniqueStrings([...directIndustries, ...inferredIndustries]);
}

function inferAbilities(input: ProfileAnalysisInput): AbilityTag[] {
  const sourceText = collectAbilityEvidenceText(input);
  const explicitAbilities = uniqueStrings([
    ...(input.transferableAbility ?? []),
    ...(input.selfReportedSkills ?? []),
  ]);
  let matchedRules = abilityInferenceRules.filter((rule) =>
    rule.keywords.some((keyword) => sourceText.includes(keyword.toLocaleLowerCase())),
  );

  if (matchedRules.length === 0) {
    matchedRules = abilityInferenceRules.filter((rule) =>
      fallbackAbilityNames[input.careerState].includes(rule.name),
    );
  }

  const inferredTags = matchedRules.map((rule): AbilityTag => {
    const explicitEvidence = explicitAbilities.find(
      (ability) =>
        ability.toLocaleLowerCase().includes(rule.name.toLocaleLowerCase()) ||
        rule.keywords.some((keyword) =>
          ability.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()),
        ),
    );
    const yearsOfExperience = inferYearsOfExperience(input) ?? 0;

    return {
      id: createStableId("ability", rule.name),
      competencyId: null,
      name: rule.name,
      category: rule.category,
      level: toAbilityLevel((explicitEvidence ? 3 : 2) + (yearsOfExperience >= 5 ? 1 : 0)),
      source: explicitEvidence ? "self-reported" : "ai-inferred",
      confidence: explicitEvidence ? 0.9 : 0.65,
      evidence: explicitEvidence
        ? [`用户将“${explicitEvidence}”列为可迁移或已有能力`]
        : [`问答内容中出现${rule.keywords.filter((keyword) => sourceText.includes(keyword.toLocaleLowerCase())).join("、") || "相关"}线索`],
    };
  });
  const inferredNames = new Set(inferredTags.map((tag) => tag.name.toLocaleLowerCase()));
  const additionalExplicitTags = explicitAbilities
    .filter((ability) => {
      const normalized = ability.toLocaleLowerCase();
      if (inferredNames.has(normalized)) return false;
      // 「行业经验」已被收成「行业认知」，不要再单独列一条。
      return !matchedRules.some((rule) =>
        rule.keywords.some((keyword) => keyword.toLocaleLowerCase() === normalized),
      );
    })
    .map(
      (ability): AbilityTag => ({
        id: createStableId("ability", ability),
        competencyId: null,
        name: ability,
        category: "transferable",
        level: 3,
        source: "self-reported",
        confidence: 0.9,
        evidence: [`用户将“${ability}”列为可迁移或已有能力`],
      }),
    );

  return [...inferredTags, ...additionalExplicitTags];
}

function buildCareerPreference(input: ProfileAnalysisInput): CareerPreference {
  const interestDirections = uniqueStrings([
    ...(input.interestDirection ?? []),
    ...(input.interests ?? []),
    ...(input.growthDirection ?? []),
    ...getAnswerStrings(input, ["transition_target_direction"]),
  ]);
  const avoidedDirections = uniqueStrings([
    ...(input.dislikeDirection ?? []),
    ...getAnswerStrings(input, ["unemployed_dislike_role"]),
  ]);
  const constraints = uniqueStrings([
    ...(input.constraints ?? []),
    ...(input.careerObstacle ?? []),
    ...getAnswerStrings(input, [
      "transition_obstacle",
      "growth_obstacle",
      "unemployed_obstacle",
    ]),
  ]);

  return {
    interestDirections,
    avoidedDirections,
    incomeExpectation: input.incomeExpectation ?? null,
    targetDirectionStatus: input.targetDirectionStatus ?? null,
    targetPeriod:
      input.targetPeriod ??
      getAnswerStrings(input, ["unemployed_target_period"])[0] ??
      null,
    constraints,
  };
}

function calculateProfileConfidence(
  input: ProfileAnalysisInput,
  abilityTags: readonly AbilityTag[],
  industryExperience: readonly string[],
): number {
  const answeredCount = input.answers.filter(
    (answer) => answerValueToStrings(answer.value).length > 0,
  ).length;
  const answerCoverage = Math.min(
    answeredCount / expectedAnswerCounts[input.careerState],
    1,
  );
  const evidenceCoverage =
    Math.min(abilityTags.length / 4, 1) * 0.12 +
    Math.min(industryExperience.length, 1) * 0.06 +
    (input.currentRole || input.previousRole || input.experienceHistory ? 0.07 : 0);

  return Number(Math.min(0.95, 0.35 + answerCoverage * 0.35 + evidenceCoverage).toFixed(2));
}

/** 纯本地、可重复执行的 Profile Analysis Agent Mock 实现。 */
export class MockProfileAnalysisService implements ProfileAnalysisService {
  async analyzeUserProfile(input: ProfileAnalysisInput): Promise<UserProfile> {
    const currentRole = input.currentRole ?? input.previousRole ?? null;
    const yearsOfExperience = inferYearsOfExperience(input);
    const industryExperience = inferIndustryExperience(input);
    const abilityTags = inferAbilities(input);
    const careerPreference = buildCareerPreference(input);
    const strengths = uniqueStrings([
      ...(input.strengths ?? []),
      ...(input.transferableAbility ?? []),
      ...abilityTags.slice(0, 4).map((ability) => ability.name),
    ]);
    const weaknesses = careerPreference.constraints.length > 0
      ? careerPreference.constraints
      : ["当前证据不足，能力短板需要在后续任务中验证"];
    const confidence = calculateProfileConfidence(
      input,
      abilityTags,
      industryExperience,
    );
    const now = new Date().toISOString();
    const stateLabel = getCareerStateLabel(input.careerState);
    const profileSeed = JSON.stringify({
      careerState: input.careerState,
      answers: input.answers,
      currentRole,
    });

    return {
      id: createStableId("profile", profileSeed),
      careerState: input.careerState,
      status: "analyzed",
      headline: currentRole ? `${stateLabel} · ${currentRole}` : stateLabel,
      summary: `基于 ${input.answers.length} 条职业问答，识别出 ${abilityTags.length} 项能力线索、${industryExperience.length} 项行业经历线索和 ${careerPreference.constraints.length} 项职业限制。`,
      currentRole,
      yearsOfExperience,
      experienceLevel: inferExperienceLevel(input, yearsOfExperience),
      industryExperience,
      abilityTags,
      strengths,
      weaknesses,
      careerPreference,
      confidence,
      interests: careerPreference.interestDirections,
      careerValues:
        careerPreference.interestDirections.length > 0
          ? careerPreference.interestDirections.slice(0, 3)
          : ["持续成长", "发挥优势"],
      constraints: careerPreference.constraints,
      sourceAnswerIds: input.answers.map((answer) => answer.questionId),
      createdAt: now,
      updatedAt: now,
    };
  }
}

export const mockProfileAnalysisService = new MockProfileAnalysisService();
