import { mockRoleCatalog } from "@/data/mock-role-catalog";
import { createStableId, uniqueStrings } from "@/lib/career-model-utils";
import type { CareerGoal, RecommendedCareerGoal } from "@/types/career-goal";
import type { UserProfile } from "@/types/user-profile";

export interface CareerGoalRecommendationService {
  recommendCareerGoals(
    userProfile: UserProfile,
  ): Promise<RecommendedCareerGoal[]>;
  recommendGrowthGoals(
    userProfile: UserProfile,
  ): Promise<RecommendedCareerGoal[]>;
  createCustomCareerGoal(
    userProfile: UserProfile,
    roleName: string,
  ): Promise<CareerGoal>;
  createCustomGrowthGoal(
    userProfile: UserProfile,
    goalName: string,
  ): Promise<CareerGoal>;
}

const growthGoalDefinitions = [
  {
    id: "senior-product-manager",
    templateGoalId: "growth-product-manager",
    roleName: "高级产品经理",
    description: "提升产品规划、项目管理和业务影响力。",
    requiredAbilities: ["需求分析", "项目管理", "商业理解"],
  },
  {
    id: "ai-product-lead",
    templateGoalId: "ai-product-manager",
    roleName: "AI产品负责人",
    description: "补充AI产品设计和技术理解能力。",
    requiredAbilities: ["AI产品设计", "LLM基础理解", "项目管理"],
  },
  {
    id: "product-expert-track",
    templateGoalId: "commercial-product-manager",
    roleName: "产品专家路线",
    description: "深入业务和行业，建立专业壁垒。",
    requiredAbilities: ["行业认知", "商业理解", "需求分析"],
  },
  {
    id: "management-track",
    templateGoalId: "operations-strategy-manager",
    roleName: "管理路线",
    description: "培养团队管理和战略能力。",
    requiredAbilities: ["管理能力", "项目管理", "沟通协调"],
  },
] as const;

function includesEvidence(evidence: readonly string[], target: string): boolean {
  const normalizedTarget = target.toLocaleLowerCase();
  return evidence.some((item) => {
    const normalizedItem = item.toLocaleLowerCase();
    return (
      normalizedItem.includes(normalizedTarget) ||
      normalizedTarget.includes(normalizedItem)
    );
  });
}

function roundScore(score: number): number {
  return Number(Math.min(0.98, Math.max(0, score)).toFixed(2));
}

/** 本地确定性 Mock；仅使用 UserProfile 中已存在的画像字段。 */
export class MockCareerGoalRecommendationService
  implements CareerGoalRecommendationService
{
  async recommendCareerGoals(
    userProfile: UserProfile,
  ): Promise<RecommendedCareerGoal[]> {
    const abilityEvidence = uniqueStrings([
      ...userProfile.abilityTags.map((ability) => ability.name),
      ...userProfile.strengths,
    ]);
    const interests = uniqueStrings([
      ...userProfile.interests,
      ...userProfile.careerPreference.interestDirections,
    ]);
    const now = new Date().toISOString();

    return mockRoleCatalog
      .map((role): RecommendedCareerGoal => {
        const matchedAbilities = role.matchAbilities.filter((ability) =>
          includesEvidence(abilityEvidence, ability),
        );
        const matchedInterests = role.interestKeywords.filter((interest) =>
          includesEvidence(interests, interest),
        );
        const stateMatches = role.preferredStates.includes(
          userProfile.careerState,
        );
        const experienceMatches = role.preferredExperienceLevels.includes(
          userProfile.experienceLevel,
        );
        const matchScore = roundScore(
          0.1 +
            matchedAbilities.length / role.matchAbilities.length * 0.5 +
            (matchedInterests.length > 0 ? 0.2 : 0) +
            (stateMatches ? 0.1 : 0) +
            (experienceMatches ? 0.1 : 0),
        );
        const requiredAbilities = role.requirements.map(
          (requirement) => requirement.name,
        );
        const userGapPreview = requiredAbilities
          .filter((ability) => !includesEvidence(abilityEvidence, ability))
          .map((ability) => `需要补充${ability}`);
        const matchReasons = uniqueStrings([
          matchedAbilities.length > 0
            ? `具备${matchedAbilities.join("、")}相关能力基础`
            : "可以通过现有经历进一步验证方向匹配度",
          matchedInterests.length > 0
            ? `兴趣方向包含${matchedInterests.join("、")}`
            : "符合当前职业探索阶段",
          stateMatches
            ? "与当前职业状态相匹配"
            : experienceMatches
              ? "当前经验阶段具备转向基础"
              : "可作为后续探索方向",
        ]).slice(0, 3);

          return {
            goalId: role.id,
            templateGoalId: role.id,
            profileId: userProfile.id,
          roleName: role.roleName,
          roleCategory: role.roleCategory,
          description: role.description,
          matchScore,
          matchReasons,
          requiredAbilities,
          userCurrentAdvantages:
            matchedAbilities.length > 0
              ? matchedAbilities
              : userProfile.strengths.slice(0, 2),
            userGapPreview:
            userGapPreview.length > 0
              ? userGapPreview
              : ["当前未发现明显核心能力差距"],
            source: "recommended",
            selected: false,
          createdAt: now,
        };
      })
      .sort((left, right) => right.matchScore - left.matchScore)
      .slice(0, 3);
  }

  async recommendGrowthGoals(
    userProfile: UserProfile,
  ): Promise<RecommendedCareerGoal[]> {
    const abilityEvidence = uniqueStrings([
      ...userProfile.abilityTags.map((ability) => ability.name),
      ...userProfile.strengths,
    ]);
    const now = new Date().toISOString();
    // 已具备一定经验（非 unknown/entry）的用户，对在职成长目标的匹配度基线更高。
    const experienceBonus =
      userProfile.experienceLevel === "senior" ||
      userProfile.experienceLevel === "expert"
        ? 0.2
        : userProfile.experienceLevel === "mid"
          ? 0.1
          : 0;

    return growthGoalDefinitions.map((definition): RecommendedCareerGoal => {
      const advantages = definition.requiredAbilities.filter((ability) =>
        includesEvidence(abilityEvidence, ability),
      );
      const gaps = definition.requiredAbilities.filter(
        (ability) => !includesEvidence(abilityEvidence, ability),
      );
      const abilityMatchRatio =
        advantages.length / definition.requiredAbilities.length;
      const roleAlignmentBonus =
        userProfile.currentRole &&
        includesEvidence([userProfile.currentRole], definition.roleName)
          ? 0.1
          : 0;
      const matchScore = roundScore(
        0.1 + abilityMatchRatio * 0.6 + experienceBonus + roleAlignmentBonus,
      );
      const matchReasons = uniqueStrings([
        advantages.length > 0
          ? `已具备${advantages.join("、")}相关基础`
          : "可结合当前岗位经历逐步建立相关基础",
        `基于当前岗位${userProfile.currentRole ? `“${userProfile.currentRole}”` : "与职业经历"}`,
        "结合当前职级与下一阶段发展诉求",
      ]).slice(0, 3);

      return {
        goalId: definition.id,
        templateGoalId: definition.templateGoalId,
        profileId: userProfile.id,
        roleName: definition.roleName,
        roleCategory: "在职成长目标",
        description: definition.description,
        matchScore,
        matchReasons,
        requiredAbilities: [...definition.requiredAbilities],
        userCurrentAdvantages:
          advantages.length > 0 ? advantages : userProfile.strengths.slice(0, 2),
        userGapPreview: gaps.map((ability) => `需要提升${ability}`),
        source: "recommended",
        selected: false,
        createdAt: now,
      };
    });
  }

  async createCustomCareerGoal(
    userProfile: UserProfile,
    roleName: string,
  ): Promise<CareerGoal> {
    const normalizedRoleName = roleName.trim();
    if (!normalizedRoleName) {
      throw new Error("请输入目标岗位名称。");
    }

    const recommendations = await this.recommendCareerGoals(userProfile);
    const keywordTemplate = mockRoleCatalog.find((role) =>
      role.customMatchKeywords.some((keyword) =>
        normalizedRoleName.toLocaleLowerCase().includes(keyword.toLocaleLowerCase()),
      ),
    );
    const template =
      keywordTemplate ??
      mockRoleCatalog.find((role) => role.id === recommendations[0]?.goalId) ??
      mockRoleCatalog[0];
    const abilityEvidence = uniqueStrings([
      ...userProfile.abilityTags.map((ability) => ability.name),
      ...userProfile.strengths,
    ]);
    const requiredAbilities = template.requirements.map(
      (requirement) => requirement.name,
    );
    const currentAdvantages = template.matchAbilities.filter((ability) =>
      includesEvidence(abilityEvidence, ability),
    );

    return {
      goalId: createStableId(
        "custom-goal",
        `${userProfile.id}:${normalizedRoleName}`,
      ),
      templateGoalId: template.id,
      profileId: userProfile.id,
      roleName: normalizedRoleName,
      roleCategory: "自定义目标岗位",
      description: `这是你自主设定的目标方向，将复用“${template.roleName}”的现有能力模板进行初步分析。`,
      matchScore: 0,
      matchReasons: [
        "由用户自主确认目标岗位",
        `使用${template.roleName}能力模板进行初步 Gap 分析`,
      ],
      requiredAbilities,
      userCurrentAdvantages:
        currentAdvantages.length > 0
          ? currentAdvantages
          : userProfile.strengths.slice(0, 2),
      userGapPreview: requiredAbilities
        .filter((ability) => !includesEvidence(abilityEvidence, ability))
        .map((ability) => `需要补充${ability}`),
      source: "custom",
      selected: true,
      createdAt: new Date().toISOString(),
    };
  }

  async createCustomGrowthGoal(
    userProfile: UserProfile,
    goalName: string,
  ): Promise<CareerGoal> {
    const normalizedGoalName = goalName.trim();
    if (!normalizedGoalName) {
      throw new Error("请输入你的成长目标。");
    }

    const template = mockRoleCatalog.find((role) =>
      role.customMatchKeywords.some((keyword) =>
        normalizedGoalName
          .toLocaleLowerCase()
          .includes(keyword.toLocaleLowerCase()),
      ),
    ) ?? mockRoleCatalog[0];
    const abilityEvidence = uniqueStrings([
      ...userProfile.abilityTags.map((ability) => ability.name),
      ...userProfile.strengths,
    ]);
    const requiredAbilities = template.requirements.map(
      (requirement) => requirement.name,
    );

    return {
      goalId: createStableId(
        "custom-growth-goal",
        `${userProfile.id}:${normalizedGoalName}`,
      ),
      templateGoalId: template.id,
      profileId: userProfile.id,
      roleName: normalizedGoalName,
      roleCategory: "自定义成长目标",
      description: "这是你自主确认的下一阶段岗位或职级目标。",
      matchScore: 0,
      matchReasons: ["由用户结合当前岗位和发展诉求自主确认"],
      requiredAbilities,
      userCurrentAdvantages: requiredAbilities.filter((ability) =>
        includesEvidence(abilityEvidence, ability),
      ),
      userGapPreview: requiredAbilities
        .filter((ability) => !includesEvidence(abilityEvidence, ability))
        .map((ability) => `需要提升${ability}`),
      source: "custom",
      selected: true,
      createdAt: new Date().toISOString(),
    };
  }
}

export const mockCareerGoalRecommendationService =
  new MockCareerGoalRecommendationService();
