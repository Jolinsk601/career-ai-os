import type { CompetencyLevel } from "./career-competency";

export interface JDRoleInfo {
  roleName: string;
  companyName?: string;
  industry?: string;
  experienceRequirement?: string;
}

export interface JDResponsibility {
  description: string;
  /** 只允许引用 Career Competency Model 中已有的 competencyId。 */
  relatedCompetencies: string[];
}

export interface JDCompetencyRequirement {
  /** 与简历侧 CompetencyEvaluation 使用同一稳定键。 */
  competencyId: string;
  /** 名称由服务端从 Career Competency Model 补充，前端不维护第二份能力表。 */
  competencyName: string;
  requirementType: "required" | "bonus";
  requiredLevel: CompetencyLevel;
  evidenceCriteria: string[];
  reasoning: string;
}

export interface JDUnmatchedRequirement {
  description: string;
}

/** JD Analysis Agent 生成的目标岗位能力画像。 */
export interface JDAnalysis {
  roleInfo: JDRoleInfo;
  responsibilities: JDResponsibility[];
  competencies: JDCompetencyRequirement[];
  unmatchedRequirements: JDUnmatchedRequirement[];
}

/** JD 岗位画像在 Career Workspace 中的持久化边界，供后续 Gap 与路线模块读取。 */
export interface TargetRoleProfile {
  id: string;
  profileId: string | null;
  goalId: string | null;
  source: "jd";
  /** 同一非空 goalId 下仅允许一条记录生效。 */
  isActive: boolean;
  targetRoleName: string;
  companyName: string | null;
  jdText: string;
  analysis: JDAnalysis;
  createdAt: string;
  updatedAt: string;
}
