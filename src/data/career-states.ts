import type { CareerState } from "@/types/career-state";

export interface CareerStateDefinition {
  id: CareerState;
  label: string;
  analysisFocus: string[];
}

/** 问答设计和画像分析可以共同引用的职业状态定义。 */
export const careerStateDefinitions: readonly CareerStateDefinition[] = [
  {
    id: "job-seeking",
    label: "正在求职，希望找到下一份工作",
    analysisFocus: ["过往经历", "求职方向", "岗位匹配度"],
  },
  {
    id: "career-change",
    label: "想转型，寻找新的职业方向",
    analysisFocus: ["可迁移能力", "职业兴趣", "转型成本"],
  },
  {
    id: "career-growth",
    label: "已在职，希望获得成长和晋升",
    analysisFocus: ["当前职责", "能力瓶颈", "晋升目标"],
  },
  {
    id: "exploring",
    label: "还不确定方向，希望探索可能性",
    analysisFocus: ["兴趣偏好", "优势线索", "职业可能性"],
  },
];
