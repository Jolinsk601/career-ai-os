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

export interface UserDataRepository {
  createUser(email: string, passwordHash: string): User;
  findUserByEmail(email: string): StoredUser | null;
  findUserById(userId: string): User | null;
  createSession(userId: string, tokenHash: string, expiresAt: string): void;
  findUserBySessionToken(tokenHash: string, now: string): User | null;
  deleteSession(tokenHash: string): void;
  saveWorkspace(userId: string, workspace: CareerWorkspaceSnapshot): void;
  loadWorkspace(userId: string): CareerWorkspaceSnapshot | null;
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
