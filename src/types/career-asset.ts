export type CareerAssetType =
  | "project"
  | "document"
  | "case"
  | "interview"
  | "portfolio";

export type CareerAssetSource = "task-evaluation" | "manual";

/** 围绕目标岗位沉淀、可作为能力证明的职业资产。 */
export interface CareerAsset {
  assetId: string;
  profileId: string;
  goalId: string;
  sourceTaskId: string | null;
  assetType: CareerAssetType;
  title: string;
  description: string;
  content: string;
  fileUrl: string | null;
  relatedAbilities: string[];
  /** 是否已经通过任务评估、可作为目标岗位的展示证明。 */
  showcaseReady: boolean;
  source: CareerAssetSource;
  createdTime: string;
}
