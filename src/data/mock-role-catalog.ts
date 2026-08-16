import type {
  AbilityCategory,
  AbilityImportance,
  AbilityLevel,
} from "@/types/ability";
import type { CareerState } from "@/types/career-state";
import type { ExperienceLevel } from "@/types/user-profile";

export interface MockRoleRequirement {
  name: string;
  category: AbilityCategory;
  targetLevel: AbilityLevel;
  importance: AbilityImportance;
}

export interface MockRoleDefinition {
  id: string;
  roleName: string;
  customMatchKeywords: readonly string[];
  roleCategory: string;
  description: string;
  requirements: readonly MockRoleRequirement[];
  matchAbilities: readonly string[];
  interestKeywords: readonly string[];
  preferredStates: readonly CareerState[];
  preferredExperienceLevels: readonly ExperienceLevel[];
}

/** Career Goal Recommendation 当前阶段使用的五类 Mock 岗位。 */
export const mockRoleCatalog: readonly MockRoleDefinition[] = [
  {
    id: "ai-product-manager",
    roleName: "AI产品经理",
    customMatchKeywords: ["AI", "人工智能", "大模型", "LLM", "智能产品"],
    roleCategory: "AI产品",
    description: "连接用户需求、业务目标与 AI 能力，推动 AI 产品从场景定义到落地验证。",
    requirements: [
      { name: "产品设计能力", category: "domain", targetLevel: 4, importance: "high" },
      { name: "LLM应用能力", category: "domain", targetLevel: 3, importance: "high" },
      { name: "Agent设计能力", category: "domain", targetLevel: 3, importance: "high" },
      { name: "AI场景判断能力", category: "domain", targetLevel: 4, importance: "high" },
      { name: "项目管理能力", category: "leadership", targetLevel: 3, importance: "medium" },
    ],
    matchAbilities: ["用户理解", "项目管理", "数据分析", "需求分析"],
    interestKeywords: ["产品", "AI", "人工智能"],
    preferredStates: ["career-change", "career-growth", "exploring"],
    preferredExperienceLevels: ["junior", "mid", "senior", "expert"],
  },
  {
    id: "growth-product-manager",
    roleName: "增长产品经理",
    customMatchKeywords: ["增长", "用户增长", "增长负责人"],
    roleCategory: "产品与增长",
    description: "围绕用户增长和业务指标设计产品策略、实验方案与迭代机制。",
    requirements: [
      { name: "用户增长", category: "domain", targetLevel: 4, importance: "high" },
      { name: "数据分析", category: "domain", targetLevel: 4, importance: "high" },
      { name: "实验设计", category: "domain", targetLevel: 3, importance: "medium" },
    ],
    matchAbilities: ["用户理解", "数据分析", "需求分析", "实验设计"],
    interestKeywords: ["产品", "运营", "增长"],
    preferredStates: ["job-seeking", "career-change", "career-growth", "exploring"],
    preferredExperienceLevels: ["junior", "mid", "senior", "expert"],
  },
  {
    id: "commercial-product-manager",
    roleName: "商业化产品经理",
    customMatchKeywords: ["商业化", "变现", "营收"],
    roleCategory: "产品与商业化",
    description: "将用户价值与商业目标结合，设计可持续的产品变现和业务增长方案。",
    requirements: [
      { name: "商业化策略", category: "domain", targetLevel: 4, importance: "high" },
      { name: "商业理解", category: "domain", targetLevel: 4, importance: "high" },
      { name: "项目管理", category: "leadership", targetLevel: 3, importance: "medium" },
    ],
    matchAbilities: ["项目管理", "商业理解", "销售能力", "沟通协调"],
    interestKeywords: ["产品", "商业", "销售", "创业"],
    preferredStates: ["career-change", "career-growth"],
    preferredExperienceLevels: ["mid", "senior", "expert"],
  },
  {
    id: "operations-strategy-manager",
    roleName: "运营策略经理",
    customMatchKeywords: ["运营", "策略", "产品运营"],
    roleCategory: "运营与策略",
    description: "通过业务分析、运营策略和跨团队协同，推动关键经营目标达成。",
    requirements: [
      { name: "运营策略", category: "domain", targetLevel: 4, importance: "high" },
      { name: "商业理解", category: "domain", targetLevel: 4, importance: "high" },
      { name: "项目管理", category: "leadership", targetLevel: 4, importance: "medium" },
    ],
    matchAbilities: ["运营策略", "商业理解", "行业认知", "管理能力"],
    interestKeywords: ["运营", "管理", "商业"],
    preferredStates: ["job-seeking", "career-change", "career-growth"],
    preferredExperienceLevels: ["mid", "senior", "expert"],
  },
  {
    id: "data-analysis",
    roleName: "数据分析方向",
    customMatchKeywords: ["数据", "分析", "BI"],
    roleCategory: "数据与分析",
    description: "通过数据处理、分析和表达，为产品与业务决策提供可靠依据。",
    requirements: [
      { name: "数据分析", category: "domain", targetLevel: 4, importance: "high" },
      { name: "SQL", category: "tool", targetLevel: 3, importance: "high" },
      { name: "数据可视化", category: "tool", targetLevel: 3, importance: "medium" },
    ],
    matchAbilities: ["数据分析", "SQL", "结构化思考", "数据可视化"],
    interestKeywords: ["数据", "技术", "分析"],
    preferredStates: ["job-seeking", "career-change", "exploring"],
    preferredExperienceLevels: ["entry", "junior", "mid", "senior"],
  },
];
