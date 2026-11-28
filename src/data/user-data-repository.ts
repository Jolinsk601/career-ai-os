import type {
  CareerWorkspaceSnapshot,
  User,
  UserMemory,
} from "@/types/user-data";
import type {
  AIUsageFeature,
  AIUsageRecord,
  AIUsageStatus,
  AIUsageTokenCount,
} from "@/types/ai-usage";

export interface StoredUser extends User {
  passwordHash: string;
}

/** 工作区条件更新结果：conflict 表示客户端基于旧版本号提交，服务端拒绝覆盖。 */
export type WorkspaceSaveResult =
  | { status: "saved"; revision: number }
  | { status: "conflict"; revision: number };

/** 任务产出附件的服务端元数据；文件本体存在磁盘/对象存储。 */
export interface TaskAttachmentRecord {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  extractedText: string;
  parseStatus: "parsed" | "empty" | "failed";
  createdAt: string;
}

export interface UserDataRepository {
  createUser(email: string, passwordHash: string): User;
  findUserByEmail(email: string): StoredUser | null;
  findUserById(userId: string): User | null;
  createSession(userId: string, tokenHash: string, expiresAt: string): void;
  findUserBySessionToken(tokenHash: string, now: string): User | null;
  deleteSession(tokenHash: string): void;
  saveWorkspace(
    userId: string,
    workspace: CareerWorkspaceSnapshot,
    expectedRevision?: number | null,
  ): WorkspaceSaveResult;
  loadWorkspace(userId: string): CareerWorkspaceSnapshot | null;
  loadWorkspaceRecord(userId: string): {
    workspace: CareerWorkspaceSnapshot;
    revision: number;
  } | null;
  insertTaskAttachment(record: TaskAttachmentRecord): void;
  findTaskAttachment(
    userId: string,
    attachmentId: string,
  ): TaskAttachmentRecord | null;
  listUserMemories(userId: string): UserMemory[];
  countAIUsageRecords(
    userId: string,
    feature: AIUsageFeature,
    startAt: string,
    endAt: string,
  ): number;
  sumAIUsageTokens(
    userId: string,
    startAt: string,
    endAt: string,
  ): number;
  reserveAIUsageRecord(
    record: AIUsageRecord,
    dailyLimit: number | null,
    startAt: string,
    endAt: string,
  ): boolean;
  updateAIUsageRecord(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): void;
  listAIUsageRecords(userId: string): AIUsageRecord[];
}
