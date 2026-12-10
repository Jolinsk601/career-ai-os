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

/** 限流事件：attempt/failure/success，按 bucket+subject 聚合。 */
export type RateLimitOutcome = "attempt" | "failure" | "success";

export interface RateLimitEventRecord {
  id: string;
  bucket: string;
  subject: string;
  outcome: RateLimitOutcome;
  weight: number;
  createdAt: string;
}

/** 用户对某个模型供应商保存的 Key（只存密文与后 4 位）。 */
export interface ProviderKeySummary {
  providerId: string;
  keyLast4: string;
  updatedAt: string;
}

export interface StoredProviderKey {
  encryptedKey: string;
  keyLast4: string;
}

/** 用户选择的供应商与模型（账号级，V1 不做逐任务切换）。 */
export interface AiModelSelection {
  providerId: string;
  model: string;
}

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
  createUser(email: string, passwordHash: string): Promise<User>;
  findUserByEmail(email: string): Promise<StoredUser | null>;
  findUserById(userId: string): Promise<User | null>;
  createSession(userId: string, tokenHash: string, expiresAt: string): Promise<void>;
  findUserBySessionToken(tokenHash: string, now: string): Promise<User | null>;
  deleteSession(tokenHash: string): Promise<void>;
  saveWorkspace(
    userId: string,
    workspace: CareerWorkspaceSnapshot,
    expectedRevision?: number | null,
  ): Promise<WorkspaceSaveResult>;
  loadWorkspace(userId: string): Promise<CareerWorkspaceSnapshot | null>;
  loadWorkspaceRecord(userId: string): Promise<{
    workspace: CareerWorkspaceSnapshot;
    revision: number;
  } | null>;
  insertTaskAttachment(record: TaskAttachmentRecord): Promise<void>;
  findTaskAttachment(
    userId: string,
    attachmentId: string,
  ): Promise<TaskAttachmentRecord | null>;
  /** 用户的全部附件元数据（导出用，不含文件内容）。 */
  listTaskAttachments(userId: string): Promise<TaskAttachmentRecord[]>;
  /** 全局查询超过保留期的附件（清理脚本用）。 */
  listExpiredTaskAttachments(
    cutoffIso: string,
    limit?: number,
  ): Promise<Array<Pick<TaskAttachmentRecord, "id" | "userId" | "storagePath" | "createdAt">>>;
  deleteTaskAttachment(attachmentId: string): Promise<void>;
  /** 统计某个时间点之后的附件数量与总大小，用于每日配额。 */
  summarizeTaskAttachmentsSince(
    userId: string,
    sinceIso: string,
  ): Promise<{ count: number; bytes: number }>;
  listProviderKeys(userId: string): Promise<ProviderKeySummary[]>;
  getProviderKey(userId: string, providerId: string): Promise<StoredProviderKey | null>;
  upsertProviderKey(input: {
    userId: string;
    providerId: string;
    encryptedKey: string;
    keyLast4: string;
  }): Promise<void>;
  deleteProviderKey(userId: string, providerId: string): Promise<void>;
  loadAiSettings(userId: string): Promise<AiModelSelection | null>;
  saveAiSettings(userId: string, providerId: string, model: string): Promise<void>;
  recordRateLimitEvent(event: RateLimitEventRecord): Promise<void>;
  countRateLimitEvents(
    bucket: string,
    subject: string,
    sinceIso: string,
    outcome?: RateLimitOutcome | null,
  ): Promise<number>;
  /** 返回最近连续失败次数（遇到第一个非 failure 即停止）。 */
  countConsecutiveRateLimitFailures(
    bucket: string,
    subject: string,
    sinceIso: string,
    maxScan?: number,
  ): Promise<number>;
  getRateLimitBlock(key: string, nowIso: string): Promise<string | null>;
  setRateLimitBlock(key: string, blockedUntilIso: string, nowIso: string): Promise<void>;
  clearRateLimitEvents(bucket: string, subject: string): Promise<void>;
  listUserMemories(userId: string): Promise<UserMemory[]>;
  /** 日限额按账号汇总全部 AI 功能，feature 参数不参与过滤。 */
  countAIUsageRecords(
    userId: string,
    feature: AIUsageFeature,
    startAt: string,
    endAt: string,
  ): Promise<number>;
  /** 物理删除该用户的数据库记录（含工作区、会话、附件元数据、用量）。 */
  deleteUserAccount(userId: string): Promise<void>;
  sumAIUsageTokens(
    userId: string,
    startAt: string,
    endAt: string,
  ): Promise<number>;
  reserveAIUsageRecord(
    record: AIUsageRecord,
    dailyLimit: number | null,
    startAt: string,
    endAt: string,
  ): Promise<boolean>;
  updateAIUsageRecord(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): Promise<void>;
  listAIUsageRecords(userId: string): Promise<AIUsageRecord[]>;
}
