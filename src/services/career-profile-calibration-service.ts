import {
  createStableId,
  toAbilityLevel,
  uniqueStrings,
} from "@/lib/career-model-utils";
import { calculateCareerMatchMetrics } from "@/lib/career-match-metrics";
import type { AbilityCategory, AbilityTag } from "@/types/ability";
import type { CareerGoal } from "@/types/career-goal";
import type {
  CareerProfileCalibration,
  ResumeProfileDraft,
} from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";

export interface CareerProfileCalibrationService {
  calibrateCareerProfile(
    initialProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    resume: ResumeProfileDraft,
  ): Promise<CareerProfileCalibration>;
}

interface ResumeAbilityRule {
  name: string;
  category: AbilityCategory;
  keywords: readonly string[];
}

/** 仅复用项目现有能力名称，不引入新的职业能力体系。 */
const resumeAbilityRules: readonly ResumeAbilityRule[] = [
  { name: "需求分析", category: "domain", keywords: ["需求", "产品方案", "用户研究"] },
  { name: "用户理解", category: "domain", keywords: ["用户", "用户洞察", "调研"] },
  { name: "数据分析", category: "domain", keywords: ["数据", "指标", "分析"] },
  { name: "项目管理", category: "leadership", keywords: ["项目", "统筹", "项目管理"] },
  { name: "沟通协调", category: "transferable", keywords: ["协作", "沟通", "跨团队"] },
  { name: "执行推进", category: "transferable", keywords: ["推进", "落地", "交付"] },
  { name: "商业理解", category: "domain", keywords: ["商业", "营收", "业务"] },
  { name: "运营策略", category: "domain", keywords: ["运营策略", "运营", "策略"] },
  { name: "用户增长", category: "domain", keywords: ["增长", "拉新", "留存"] },
  { name: "管理能力", category: "leadership", keywords: ["团队管理", "带团队", "管理"] },
  { name: "行业认知", category: "domain", keywords: ["行业研究", "行业", "赛道"] },
  { name: "AI产品设计", category: "domain", keywords: ["AI产品", "人工智能产品", "智能产品"] },
  { name: "LLM基础理解", category: "domain", keywords: ["LLM", "大模型", "Prompt", "Agent"] },
  { name: "SQL", category: "tool", keywords: ["SQL", "数据库"] },
  { name: "数据可视化", category: "tool", keywords: ["数据可视化", "BI", "看板"] },
];

function calibrateAbilities(
  initialProfile: UserProfile,
  resume: ResumeProfileDraft,
): AbilityTag[] {
  const resumeText = resume.textContent?.toLocaleLowerCase() ?? "";
  const abilityByName = new Map(
    initialProfile.abilityTags.map((ability) => [
      ability.name.toLocaleLowerCase(),
      { ...ability, evidence: [...ability.evidence] },
    ]),
  );

  if (!resumeText) return [...abilityByName.values()];

  for (const rule of resumeAbilityRules) {
    const matchedKeywords = rule.keywords.filter((keyword) =>
      resumeText.includes(keyword.toLocaleLowerCase()),
    );
    if (matchedKeywords.length === 0) continue;

    const key = rule.name.toLocaleLowerCase();
    const existing = abilityByName.get(key);
    const resumeEvidence = `简历内容包含“${matchedKeywords.slice(0, 3).join("、")}”相关经历`;

    abilityByName.set(
      key,
      existing
        ? {
            ...existing,
            level: toAbilityLevel(existing.level + 1),
            source: "ai-inferred",
            confidence: Math.max(existing.confidence, 0.86),
            evidence: uniqueStrings([...existing.evidence, resumeEvidence]),
          }
        : {
            id: createStableId("ability", rule.name),
            name: rule.name,
            category: rule.category,
            level: matchedKeywords.length >= 2 ? 3 : 2,
            source: "ai-inferred",
            confidence: 0.82,
            evidence: [resumeEvidence],
          },
    );
  }

  return [...abilityByName.values()];
}

/** 当前阶段的本地确定性校准 Agent；接口可直接替换为服务端 LLM 实现。 */
export class MockCareerProfileCalibrationService
  implements CareerProfileCalibrationService
{
  async calibrateCareerProfile(
    initialProfile: UserProfile,
    selectedCareerGoal: CareerGoal,
    resume: ResumeProfileDraft,
  ): Promise<CareerProfileCalibration> {
    const currentAbilityTags = calibrateAbilities(initialProfile, resume);
    const profileWithCalibratedAbilities: UserProfile = {
      ...initialProfile,
      abilityTags: currentAbilityTags,
    };
    const matchMetrics = calculateCareerMatchMetrics(
      profileWithCalibratedAbilities,
      selectedCareerGoal,
    );
    const abilityGaps = matchMetrics.abilityGaps
      .filter((gap) => gap.gapLevel > 0)
      .map((gap) => gap.ability);
    const targetMatchScore = matchMetrics.matchScore;
    const strengths = uniqueStrings([
      ...initialProfile.strengths,
      ...currentAbilityTags
        .filter((ability) => ability.level >= 3)
        .map((ability) => ability.name),
    ]).slice(0, 8);
    const sourceLabel =
      resume.source === "text"
        ? "文本简历"
        : resume.fileName ?? "已上传简历文件";
    const now = new Date().toISOString();
    const calibratedProfile: UserProfile = {
      ...initialProfile,
      summary: `结合快速问卷与${sourceLabel}完成职业画像校准，当前识别出 ${currentAbilityTags.length} 项能力证据。`,
      abilityTags: currentAbilityTags,
      strengths,
      weaknesses:
        abilityGaps.length > 0
          ? abilityGaps.map((ability) => `目标能力“${ability}”证据仍需补充`)
          : initialProfile.weaknesses,
      confidence: Number(
        Math.min(
          0.98,
          initialProfile.confidence + (resume.textContent ? 0.1 : 0.04),
        ).toFixed(2),
      ),
      updatedAt: now,
    };

    return {
      calculationVersion: "v0.2.1-complementary",
      profileId: initialProfile.id,
      goalId: selectedCareerGoal.goalId,
      calibratedProfile,
      currentAbilityTags,
      strengths,
      abilityGaps,
      targetMatchScore,
      matchReasons: uniqueStrings([
        strengths.length > 0
          ? `已识别${strengths.slice(0, 3).join("、")}等优势`
          : "已建立基础职业经历证据",
        abilityGaps.length > 0
          ? `仍需补充${abilityGaps.slice(0, 3).join("、")}`
          : "核心能力证据与目标要求基本匹配",
        `目标方向为${selectedCareerGoal.roleName}`,
      ]),
      source: resume.source,
      sourceLabel,
      resumeSavedAt: resume.savedAt,
      analyzedAt: now,
    };
  }
}

export const mockCareerProfileCalibrationService =
  new MockCareerProfileCalibrationService();
