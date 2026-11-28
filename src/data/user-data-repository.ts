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
  /** 统计某个时间点之后的附件数量与总大小，用于每日配额。 */
  summarizeTaskAttachmentsSince(
    userId: string,
    sinceIso: string,
  ): { count: number; bytes: number };
  listProviderKeys(userId: string): ProviderKeySummary[];
  getProviderKey(userId: string, providerId: string): StoredProviderKey | null;
  upsertProviderKey(input: {
    userId: string;
    providerId: string;
    encryptedKey: string;
    keyLast4: string;
  }): void;
  deleteProviderKey(userId: string, providerId: string): void;
  loadAiSettings(userId: string): AiModelSelection | null;
  saveAiSettings(userId: string, providerId: string, model: string): void;
  recordRateLimitEvent(event: RateLimitEventRecord): void;
  countRateLimitEvents(
    bucket: string,
    subject: string,
    sinceIso: string,
    outcome?: RateLimitOutcome | null,
  ): number;
  /** 返回最近连续失败次数（遇到第一个非 failure 即停止）。 */
  countConsecutiveRateLimitFailures(
    bucket: string,
    subject: string,
    sinceIso: string,
    maxScan?: number,
  ): number;
  getRateLimitBlock(key: string, nowIso: string): string | null;
  setRateLimitBlock(key: string, blockedUntilIso: string, nowIso: string): void;
  clearRateLimitEvents(bucket: string, subject: string): void;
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
