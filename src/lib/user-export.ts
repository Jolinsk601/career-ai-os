import {
  getAttachmentExpiry,
  getAttachmentRetentionDays,
} from "@/lib/attachment-retention";
import type { TaskAttachmentRecord } from "@/data/user-data-repository";
import type { CareerWorkspaceSnapshot, User } from "@/types/user-data";

/**
 * 用户数据导出（PRD §10.4 / FR-40）。
 *
 * 原则：白名单式挑选字段，绝不整份拷贝对象——避免以后新增的内部字段
 * （比如 Key 密文、内部标记）被顺手带进导出文件。
 * 明确排除：密码哈希、Session token、任何 API Key（含密文与后 4 位）、他人数据。
 */
export const USER_EXPORT_VERSION = "v1";

export interface UserExportAttachment {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  parseStatus: TaskAttachmentRecord["parseStatus"];
  createdAt: string;
  /** 到期时间与“即将到期”状态（≤7 天提示）。 */
  expiresAt: string;
  daysUntilExpiry: number;
  expiryStatus: "active" | "expiring_soon" | "expired";
  /** 与 expiryStatus 一致的现成提示文案；正常时为 null。 */
  expiryMessage: string | null;
  /** 兼容字段：等价于 expiryStatus === "expired"。 */
  expired: boolean;
  downloadUrl: string;
}

export interface UserExportPayload {
  exportVersion: string;
  exportedAt: string;
  account: {
    id: string;
    email: string;
    createdAt: string;
  };
  profile: CareerWorkspaceSnapshot["userProfile"];
  careerGoal: CareerWorkspaceSnapshot["selectedCareerGoal"];
  goalAnalysis: CareerWorkspaceSnapshot["careerGoalAnalysis"];
  resumeDraft: CareerWorkspaceSnapshot["resumeProfileDraft"];
  calibration: CareerWorkspaceSnapshot["careerProfileCalibration"];
  gapAnalysis: CareerWorkspaceSnapshot["careerGapAnalysis"];
  roadmap: CareerWorkspaceSnapshot["growthRoadmap"];
  dailyTasks: CareerWorkspaceSnapshot["dailyTasks"];
  taskHistory: CareerWorkspaceSnapshot["taskHistory"];
  growthRecord: CareerWorkspaceSnapshot["growthRecord"];
  careerAssets: CareerWorkspaceSnapshot["careerAssets"];
  completedCapabilities: CareerWorkspaceSnapshot["completedCapabilities"];
  targetRoleProfiles: CareerWorkspaceSnapshot["targetRoleProfiles"];
  coachConversation: CareerWorkspaceSnapshot["careerCoachConversation"];
  attachments: UserExportAttachment[];
  excludedFields: string[];
  retention: { attachmentRetentionDays: number };
}

export function buildUserExport(input: {
  user: User;
  workspace: CareerWorkspaceSnapshot | null;
  attachments: TaskAttachmentRecord[];
  now?: Date;
}): UserExportPayload {
  const now = input.now ?? new Date();
  const workspace = input.workspace;
  return {
    exportVersion: USER_EXPORT_VERSION,
    exportedAt: now.toISOString(),
    account: {
      id: input.user.id,
      email: input.user.email,
      createdAt: input.user.createdAt,
    },
    profile: workspace?.userProfile ?? null,
    careerGoal: workspace?.selectedCareerGoal ?? null,
    goalAnalysis: workspace?.careerGoalAnalysis ?? null,
    resumeDraft: workspace?.resumeProfileDraft ?? null,
    calibration: workspace?.careerProfileCalibration ?? null,
    gapAnalysis: workspace?.careerGapAnalysis ?? null,
    roadmap: workspace?.growthRoadmap ?? null,
    dailyTasks: workspace?.dailyTasks ?? [],
    taskHistory: workspace?.taskHistory ?? [],
    growthRecord: workspace?.growthRecord ?? null,
    careerAssets: workspace?.careerAssets ?? [],
    completedCapabilities: workspace?.completedCapabilities ?? [],
    targetRoleProfiles: workspace?.targetRoleProfiles ?? [],
    coachConversation: workspace?.careerCoachConversation ?? null,
    attachments: input.attachments.map((attachment) => {
      const expiry = getAttachmentExpiry(attachment.createdAt, now);
      return {
        attachmentId: attachment.id,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
        parseStatus: attachment.parseStatus,
        createdAt: attachment.createdAt,
        expiresAt: expiry.expiresAt,
        daysUntilExpiry: expiry.daysUntilExpiry,
        expiryStatus: expiry.status,
        expiryMessage: expiry.message,
        expired: expiry.status === "expired",
        downloadUrl: `/api/daily-tasks/attachments/${attachment.id}`,
      };
    }),
    excludedFields: [
      "passwordHash",
      "authSessions",
      "providerApiKeys",
      "apiKeyCiphertext",
      "apiKeyLast4",
    ],
    retention: { attachmentRetentionDays: getAttachmentRetentionDays() },
  };
}
