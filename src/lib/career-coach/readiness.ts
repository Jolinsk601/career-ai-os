/**
 * 职业教练的前置环节检查（纯函数，不调用模型）。
 * 顺序和各页面自身的前置要求一致：后一步依赖前一步，所以前一步没完成时，后面的都视为未完成。
 */
export type CareerCoachStepKey = "profile" | "goal" | "jd" | "gap" | "roadmap";

export interface CareerCoachStep {
  key: CareerCoachStepKey;
  /** 环节名称 */
  label: string;
  /** 对应页面在界面上显示的标题，方便用户找到 */
  pageName: string;
  href: string;
  /** 一句话说明这一步要做什么 */
  hint: string;
  done: boolean;
}

export interface CareerCoachReadinessInput {
  hasProfile: boolean;
  hasGoal: boolean;
  hasTargetRoleProfile: boolean;
  hasCurrentGapAnalysis: boolean;
  hasRoadmap: boolean;
}

export interface CareerCoachReadiness {
  ready: boolean;
  steps: CareerCoachStep[];
  firstMissing: CareerCoachStep | null;
}

const STEP_DEFINITIONS: Array<Omit<CareerCoachStep, "done"> & { field: keyof CareerCoachReadinessInput }> = [
  {
    key: "profile",
    field: "hasProfile",
    label: "职业画像与能力分析",
    pageName: "开始你的职业探索",
    href: "/onboarding",
    hint: "回答几个关键问题，生成你的初始职业画像。",
  },
  {
    key: "goal",
    field: "hasGoal",
    label: "确认目标岗位",
    pageName: "你的初始职业画像（目标推荐）",
    href: "/career-goals",
    hint: "从推荐方向里确认一个你要冲的目标岗位。",
  },
  {
    key: "jd",
    field: "hasTargetRoleProfile",
    label: "目标岗位分析",
    pageName: "上传目标岗位 JD",
    href: "/jd-analysis",
    hint: "上传一份目标岗位 JD，拆解出岗位的能力要求。",
  },
  {
    key: "gap",
    field: "hasCurrentGapAnalysis",
    label: "能力差距分析",
    pageName: "距离目标岗位，你还缺哪些能力？",
    href: "/career-gap",
    hint: "对比你的能力和岗位要求，找出要优先补的能力。",
  },
  {
    key: "roadmap",
    field: "hasRoadmap",
    label: "成长路线规划",
    pageName: "成长路线",
    href: "/growth-roadmap",
    hint: "根据能力差距生成你的阶段性成长路线。",
  },
];

export function evaluateCareerCoachReadiness(input: CareerCoachReadinessInput): CareerCoachReadiness {
  let previousDone = true;
  const steps: CareerCoachStep[] = STEP_DEFINITIONS.map(({ field, ...step }) => {
    const done = previousDone && input[field];
    previousDone = done;
    return { ...step, done };
  });
  const firstMissing = steps.find((step) => !step.done) ?? null;
  return { ready: firstMissing === null, steps, firstMissing };
}
