import type { PgQueryExecutor } from "@/data/postgres-database";
import type {
  AiModelSelection,
  ProviderKeySummary,
  RateLimitEventRecord,
  RateLimitOutcome,
  StoredProviderKey,
  StoredUser,
  TaskAttachmentRecord,
  WorkspaceSaveResult,
} from "@/data/user-data-repository";
import { resolveWorkspaceWrite } from "@/lib/workspace-revision";
import type { AIUsageFeature, AIUsageRecord, AIUsageStatus, AIUsageTokenCount } from "@/types/ai-usage";
import type {
  CareerWorkspaceSnapshot,
  User,
  UserMemory,
} from "@/types/user-data";

/**
 * PostgreSQL 版 repository（阿里云 RDS PG 16）。
 *
 * 与 SQLite 版语义一致，但所有方法都是 async —— 这也是切换驱动前必须完成的
 * 那一步改造：调用方要 await（见迁移文档“代码侧改造”）。本类提前写好并
 * 用 PGlite 验证 SQL，避免迁移当天再写。
 */
export class PgUserDataRepository {
  constructor(private readonly executor: PgQueryExecutor) {}

  private async query<T>(sql: string, params: unknown[] = []) {
    return this.executor.query<T>(sql, params);
  }

  async createUser(email: string, passwordHash: string): Promise<User> {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const { rows } = await this.query<{
      id: string;
      email: string;
      created_at: string;
      updated_at: string;
    }>(
      `INSERT INTO users (id, email, password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $4)
       RETURNING id, email, created_at, updated_at`,
      [id, email, passwordHash, now],
    );
    const row = rows[0];
    return {
      id: row.id,
      email: row.email,
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async findUserByEmail(email: string): Promise<StoredUser | null> {
    const { rows } = await this.query<{
      id: string;
      email: string;
      password_hash: string;
      created_at: string;
      updated_at: string;
    }>("SELECT * FROM users WHERE email = $1", [email]);
    return rows[0] ? toStoredUser(rows[0]) : null;
  }

  async findUserById(userId: string): Promise<User | null> {
    const { rows } = await this.query<{
      id: string;
      email: string;
      password_hash: string;
      created_at: string;
      updated_at: string;
    }>("SELECT * FROM users WHERE id = $1", [userId]);
    if (!rows[0]) return null;
    const { passwordHash: _passwordHash, ...user } = toStoredUser(rows[0]);
    void _passwordHash;
    return user;
  }

  async createSession(
    userId: string,
    tokenHash: string,
    expiresAt: string,
  ): Promise<void> {
    await this.query(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
       VALUES ($1, $2, $3, $4)`,
      [tokenHash, userId, expiresAt, new Date().toISOString()],
    );
  }

  async findUserBySessionToken(
    tokenHash: string,
    now: string,
  ): Promise<User | null> {
    await this.query("DELETE FROM auth_sessions WHERE expires_at <= $1", [now]);
    const { rows } = await this.query<{
      id: string;
      email: string;
      password_hash: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT users.* FROM auth_sessions
       JOIN users ON users.id = auth_sessions.user_id
       WHERE auth_sessions.token_hash = $1 AND auth_sessions.expires_at > $2`,
      [tokenHash, now],
    );
    if (!rows[0]) return null;
    const { passwordHash: _passwordHash, ...user } = toStoredUser(rows[0]);
    void _passwordHash;
    return user;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.query("DELETE FROM auth_sessions WHERE token_hash = $1", [tokenHash]);
  }

  async saveWorkspace(
    userId: string,
    workspace: CareerWorkspaceSnapshot,
    expectedRevision?: number | null,
  ): Promise<WorkspaceSaveResult> {
    const snapshot = JSON.stringify(workspace);
    if (expectedRevision === undefined || expectedRevision === null) {
      const { rows } = await this.query<{ revision: string | number }>(
        `INSERT INTO career_workspaces (user_id, snapshot_json, revision, updated_at)
         VALUES ($1, $2::jsonb, 1, now())
         ON CONFLICT (user_id) DO UPDATE SET
           snapshot_json = excluded.snapshot_json,
           revision = career_workspaces.revision + 1,
           updated_at = now()
         RETURNING revision`,
        [userId, snapshot],
      );
      await this.saveProfileProjection(userId, workspace);
      return { status: "saved", revision: Number(rows[0].revision) };
    }

    // 条件更新：只有版本号一致才写，回来的是新版本号。
    const { rows, rowCount } = await this.query<{ revision: string | number }>(
      `UPDATE career_workspaces
       SET snapshot_json = $2::jsonb, revision = revision + 1, updated_at = now()
       WHERE user_id = $1 AND revision = $3
       RETURNING revision`,
      [userId, snapshot, expectedRevision],
    );
    if (rowCount && rows[0]) {
      await this.saveProfileProjection(userId, workspace);
      return { status: "saved", revision: Number(rows[0].revision) };
    }

    const existing = await this.loadWorkspaceRecord(userId);
    if (!existing) {
      const decision = resolveWorkspaceWrite(0, expectedRevision);
      if (decision.status === "conflict") return decision;
      const inserted = await this.query<{ revision: string | number }>(
        `INSERT INTO career_workspaces (user_id, snapshot_json, revision, updated_at)
         VALUES ($1, $2::jsonb, $3, now())
         RETURNING revision`,
        [userId, snapshot, decision.revision],
      );
      await this.saveProfileProjection(userId, workspace);
      return { status: "saved", revision: Number(inserted.rows[0].revision) };
    }
    return { status: "conflict", revision: existing.revision };
  }

  private async saveProfileProjection(
    userId: string,
    workspace: CareerWorkspaceSnapshot,
  ): Promise<void> {
    const profile = workspace.userProfile;
    const goal = workspace.selectedCareerGoal;
    if (!profile || !goal) return;
    await this.query(
      `INSERT INTO career_profiles (
         id, user_id, target_role, career_stage, profile_summary,
         strengths_json, weaknesses_json, created_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, now())
       ON CONFLICT (user_id) DO UPDATE SET
         id = excluded.id,
         target_role = excluded.target_role,
         career_stage = excluded.career_stage,
         profile_summary = excluded.profile_summary,
         strengths_json = excluded.strengths_json,
         weaknesses_json = excluded.weaknesses_json,
         updated_at = now()`,
      [
        profile.id,
        userId,
        goal.roleName,
        workspace.growthRoadmap?.currentStage ?? profile.careerState,
        profile.summary,
        JSON.stringify(profile.strengths),
        JSON.stringify(profile.weaknesses),
        profile.createdAt,
      ],
    );
  }

  async loadWorkspace(userId: string): Promise<CareerWorkspaceSnapshot | null> {
    const record = await this.loadWorkspaceRecord(userId);
    return record?.workspace ?? null;
  }

  async loadWorkspaceRecord(
    userId: string,
  ): Promise<{ workspace: CareerWorkspaceSnapshot; revision: number } | null> {
    const { rows } = await this.query<{
      snapshot_json: CareerWorkspaceSnapshot;
      revision: string | number;
    }>(
      "SELECT snapshot_json, revision FROM career_workspaces WHERE user_id = $1",
      [userId],
    );
    if (!rows[0]) return null;
    return {
      workspace: rows[0].snapshot_json,
      revision: Number(rows[0].revision),
    };
  }

  async insertTaskAttachment(record: TaskAttachmentRecord): Promise<void> {
    await this.query(
      `INSERT INTO task_attachments (
         id, user_id, file_name, mime_type, size_bytes, storage_key,
         extracted_text, parse_status, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        record.id,
        record.userId,
        record.fileName,
        record.mimeType,
        record.sizeBytes,
        record.storagePath,
        record.extractedText,
        record.parseStatus,
        record.createdAt,
      ],
    );
  }

  async findTaskAttachment(
    userId: string,
    attachmentId: string,
  ): Promise<TaskAttachmentRecord | null> {
    const { rows } = await this.query<{
      id: string;
      user_id: string;
      file_name: string;
      mime_type: string;
      size_bytes: string | number;
      storage_key: string;
      extracted_text: string;
      parse_status: TaskAttachmentRecord["parseStatus"];
      created_at: string;
    }>(
      "SELECT * FROM task_attachments WHERE id = $1 AND user_id = $2",
      [attachmentId, userId],
    );
    const row = rows[0];
    return row
      ? {
          id: row.id,
          userId: row.user_id,
          fileName: row.file_name,
          mimeType: row.mime_type,
          sizeBytes: Number(row.size_bytes),
          storagePath: row.storage_key,
          extractedText: row.extracted_text,
          parseStatus: row.parse_status,
          createdAt: new Date(row.created_at).toISOString(),
        }
      : null;
  }

  async listTaskAttachments(userId: string): Promise<TaskAttachmentRecord[]> {
    const { rows } = await this.query<TaskAttachmentRecord>(
      `SELECT * FROM task_attachments WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return rows.map((row) => ({ ...row, sizeBytes: Number(row.sizeBytes) }));
  }

  async listExpiredTaskAttachments(
    cutoffIso: string,
    limit = 500,
  ): Promise<
    Array<Pick<TaskAttachmentRecord, "id" | "userId" | "storagePath" | "createdAt">>
  > {
    const { rows } = await this.query<{
      id: string;
      user_id: string;
      storage_key: string;
      created_at: string;
    }>(
      `SELECT id, user_id, storage_key, created_at FROM task_attachments
       WHERE created_at < $1 ORDER BY created_at ASC LIMIT $2`,
      [cutoffIso, limit],
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      storagePath: row.storage_key,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async deleteTaskAttachment(attachmentId: string): Promise<void> {
    await this.query("DELETE FROM task_attachments WHERE id = $1", [attachmentId]);
  }

  async summarizeTaskAttachmentsSince(
    userId: string,
    sinceIso: string,
  ): Promise<{ count: number; bytes: number }> {
    const { rows } = await this.query<{ count: string; bytes: string }>(
      `SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS bytes
       FROM task_attachments WHERE user_id = $1 AND created_at >= $2`,
      [userId, sinceIso],
    );
    return { count: Number(rows[0].count), bytes: Number(rows[0].bytes) };
  }

  async listProviderKeys(userId: string): Promise<ProviderKeySummary[]> {
    const { rows } = await this.query<{
      provider_id: string;
      key_last4: string;
      updated_at: string;
    }>(
      `SELECT provider_id, key_last4, updated_at FROM user_provider_keys
       WHERE user_id = $1 ORDER BY provider_id`,
      [userId],
    );
    return rows.map((row) => ({
      providerId: row.provider_id,
      keyLast4: row.key_last4,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  }

  async getProviderKey(
    userId: string,
    providerId: string,
  ): Promise<StoredProviderKey | null> {
    const { rows } = await this.query<{
      encrypted_key: string;
      key_last4: string;
    }>(
      `SELECT encrypted_key, key_last4 FROM user_provider_keys
       WHERE user_id = $1 AND provider_id = $2`,
      [userId, providerId],
    );
    return rows[0]
      ? { encryptedKey: rows[0].encrypted_key, keyLast4: rows[0].key_last4 }
      : null;
  }

  async upsertProviderKey(input: {
    userId: string;
    providerId: string;
    encryptedKey: string;
    keyLast4: string;
  }): Promise<void> {
    await this.query(
      `INSERT INTO user_provider_keys (
         user_id, provider_id, encrypted_key, key_last4, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,now(),now())
       ON CONFLICT (user_id, provider_id) DO UPDATE SET
         encrypted_key = excluded.encrypted_key,
         key_last4 = excluded.key_last4,
         updated_at = now()`,
      [input.userId, input.providerId, input.encryptedKey, input.keyLast4],
    );
  }

  async deleteProviderKey(userId: string, providerId: string): Promise<void> {
    await this.query(
      "DELETE FROM user_provider_keys WHERE user_id = $1 AND provider_id = $2",
      [userId, providerId],
    );
  }

  async loadAiSettings(userId: string): Promise<AiModelSelection | null> {
    const { rows } = await this.query<{ provider_id: string; model: string }>(
      "SELECT provider_id, model FROM user_ai_settings WHERE user_id = $1",
      [userId],
    );
    return rows[0]
      ? { providerId: rows[0].provider_id, model: rows[0].model }
      : null;
  }

  async saveAiSettings(
    userId: string,
    providerId: string,
    model: string,
  ): Promise<void> {
    await this.query(
      `INSERT INTO user_ai_settings (user_id, provider_id, model, updated_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (user_id) DO UPDATE SET
         provider_id = excluded.provider_id,
         model = excluded.model,
         updated_at = now()`,
      [userId, providerId, model],
    );
  }

  async recordRateLimitEvent(event: RateLimitEventRecord): Promise<void> {
    await this.query(
      `INSERT INTO rate_limit_events (id, bucket, subject, outcome, weight, created_at)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        event.id,
        event.bucket,
        event.subject,
        event.outcome,
        event.weight,
        event.createdAt,
      ],
    );
  }

  async countRateLimitEvents(
    bucket: string,
    subject: string,
    sinceIso: string,
    outcome: RateLimitOutcome | null = null,
  ): Promise<number> {
    const { rows } = await this.query<{ total: string }>(
      `SELECT COALESCE(SUM(weight), 0) AS total FROM rate_limit_events
       WHERE bucket = $1 AND subject = $2 AND created_at >= $3
         AND ($4::text IS NULL OR outcome = $4)`,
      [bucket, subject, sinceIso, outcome],
    );
    return Number(rows[0].total);
  }

  async countConsecutiveRateLimitFailures(
    bucket: string,
    subject: string,
    sinceIso: string,
    maxScan = 50,
  ): Promise<number> {
    const { rows } = await this.query<{ outcome: string }>(
      `SELECT outcome FROM rate_limit_events
       WHERE bucket = $1 AND subject = $2 AND created_at >= $3
       ORDER BY created_at DESC LIMIT $4`,
      [bucket, subject, sinceIso, maxScan],
    );
    let failures = 0;
    for (const row of rows) {
      if (row.outcome !== "failure") break;
      failures += 1;
    }
    return failures;
  }

  async getRateLimitBlock(key: string, nowIso: string): Promise<string | null> {
    const { rows } = await this.query<{ blocked_until: string }>(
      "SELECT blocked_until FROM rate_limit_blocks WHERE key = $1 AND blocked_until > $2",
      [key, nowIso],
    );
    return rows[0] ? new Date(rows[0].blocked_until).toISOString() : null;
  }

  async setRateLimitBlock(
    key: string,
    blockedUntilIso: string,
    nowIso: string,
  ): Promise<void> {
    await this.query(
      `INSERT INTO rate_limit_blocks (key, blocked_until, created_at)
       VALUES ($1,$2,$3)
       ON CONFLICT (key) DO UPDATE SET
         blocked_until = excluded.blocked_until,
         created_at = excluded.created_at`,
      [key, blockedUntilIso, nowIso],
    );
  }

  async clearRateLimitEvents(bucket: string, subject: string): Promise<void> {
    await this.query(
      "DELETE FROM rate_limit_events WHERE bucket = $1 AND subject = $2",
      [bucket, subject],
    );
  }

  async listUserMemories(userId: string): Promise<UserMemory[]> {
    const { rows } = await this.query<{
      id: string;
      user_id: string;
      memory_type: string;
      content_json: unknown;
      importance: number;
      created_at: string;
    }>(
      "SELECT * FROM user_memories WHERE user_id = $1 ORDER BY importance DESC",
      [userId],
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      memoryType: row.memory_type,
      content: row.content_json,
      importance: row.importance,
      createdAt: new Date(row.created_at).toISOString(),
    })) as UserMemory[];
  }

  async countAIUsageRecords(
    userId: string,
    feature: AIUsageFeature,
    startAt: string,
    endAt: string,
  ): Promise<number> {
    void feature;
    const { rows } = await this.query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM ai_usage_records
       WHERE user_id = $1 AND created_at >= $2 AND created_at < $3`,
      [userId, startAt, endAt],
    );
    return Number(rows[0].total);
  }

  async sumAIUsageTokens(
    userId: string,
    startAt: string,
    endAt: string,
  ): Promise<number> {
    const { rows } = await this.query<{ total: string | null }>(
      `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_usage_records
       WHERE user_id = $1 AND created_at >= $2 AND created_at < $3`,
      [userId, startAt, endAt],
    );
    return Number(rows[0].total ?? 0);
  }

  async reserveAIUsageRecord(
    record: AIUsageRecord,
    dailyLimit: number | null,
    startAt: string,
    endAt: string,
  ): Promise<boolean> {
    if (dailyLimit !== null) {
      const count = await this.countAIUsageRecords(
        record.userId,
        record.feature,
        startAt,
        endAt,
      );
      if (count >= dailyLimit) return false;
    }
    await this.query(
      `INSERT INTO ai_usage_records (
         id, user_id, feature, status, input_tokens, output_tokens, total_tokens, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.id,
        record.userId,
        record.feature,
        record.status,
        record.inputTokens,
        record.outputTokens,
        record.totalTokens,
        record.createdAt,
      ],
    );
    return true;
  }

  async updateAIUsageRecord(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): Promise<void> {
    await this.query(
      `UPDATE ai_usage_records
       SET status = $2, input_tokens = $3, output_tokens = $4, total_tokens = $5
       WHERE id = $1`,
      [recordId, status, usage.inputTokens, usage.outputTokens, usage.totalTokens],
    );
  }

  async listAIUsageRecords(userId: string): Promise<AIUsageRecord[]> {
    const { rows } = await this.query<{
      id: string;
      user_id: string;
      feature: AIUsageFeature;
      status: AIUsageStatus;
      input_tokens: number | null;
      output_tokens: number | null;
      total_tokens: number | null;
      created_at: string;
    }>(
      "SELECT * FROM ai_usage_records WHERE user_id = $1 ORDER BY created_at DESC",
      [userId],
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      feature: row.feature,
      status: row.status,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      totalTokens: row.total_tokens,
      createdAt: new Date(row.created_at).toISOString(),
    }));
  }

  async deleteUserAccount(userId: string): Promise<void> {
    await this.query("DELETE FROM ai_usage_records WHERE user_id = $1", [userId]);
    await this.query("DELETE FROM rate_limit_events WHERE subject = $1", [userId]);
    await this.query("DELETE FROM users WHERE id = $1", [userId]);
  }
}

function toStoredUser(row: {
  id: string;
  email: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}): StoredUser {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}
