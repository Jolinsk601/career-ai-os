import "server-only";

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

import Database from "better-sqlite3";

import { resolveWorkspaceWrite } from "@/lib/workspace-revision";
import type { TaskAttachmentRecord } from "@/data/user-data-repository";

import type { UserDataRepository, StoredUser, WorkspaceSaveResult } from "./user-data-repository";
import type {
  AIUsageFeature,
  AIUsageRecord,
  AIUsageStatus,
  AIUsageTokenCount,
} from "@/types/ai-usage";
import type {
  CareerWorkspaceSnapshot,
  User,
  UserMemory,
} from "@/types/user-data";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: string;
  updated_at: string;
}

interface WorkspaceRow {
  snapshot_json: string;
  revision?: number;
}

interface MemoryRow {
  id: string;
  user_id: string;
  memory_type: UserMemory["memoryType"];
  content_json: string;
  importance: number;
  created_at: string;
}

interface AIUsageRow {
  id: string;
  user_id: string;
  feature: AIUsageFeature;
  status: AIUsageStatus;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  created_at: string;
}

function toPublicUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getDatabasePath(): string {
  return resolve(process.env.CAREER_OS_DATABASE_PATH ?? ".data/career-os.sqlite");
}

function createDatabase(): Database.Database {
  const databasePath = getDatabasePath();
  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS career_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT NOT NULL,
      career_stage TEXT NOT NULL,
      profile_summary TEXT NOT NULL,
      strengths_json TEXT NOT NULL,
      weaknesses_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS resume_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_name TEXT,
      file_url TEXT,
      raw_text TEXT NOT NULL,
      experience_facts_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS competency_assessments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      competency_name TEXT NOT NULL,
      assessment_status TEXT NOT NULL DEFAULT 'assessed',
      level TEXT,
      confidence REAL NOT NULL,
      reasoning TEXT NOT NULL,
      evidence_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, competency_name)
    );

    CREATE TABLE IF NOT EXISTS growth_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL,
      content_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      memory_type TEXT NOT NULL,
      content_json TEXT NOT NULL,
      importance REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS career_workspaces (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      snapshot_json TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ai_usage_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      feature TEXT NOT NULL,
      status TEXT NOT NULL,
      input_tokens INTEGER,
      output_tokens INTEGER,
      total_tokens INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_resume_records_user
      ON resume_records(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_competency_assessments_user
      ON competency_assessments(user_id);
    CREATE INDEX IF NOT EXISTS idx_growth_records_user
      ON growth_records(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_user_memories_user
      ON user_memories(user_id, importance DESC);
    CREATE INDEX IF NOT EXISTS idx_ai_usage_user_feature_created
      ON ai_usage_records(user_id, feature, created_at DESC);

    CREATE TABLE IF NOT EXISTS task_attachments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      storage_path TEXT NOT NULL,
      extracted_text TEXT NOT NULL DEFAULT '',
      parse_status TEXT NOT NULL DEFAULT 'empty',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_task_attachments_user
      ON task_attachments(user_id, created_at DESC);
  `);

  // 工作区快照版本号：多标签页/多设备并发写入时用于条件更新，避免旧快照覆盖新进度。
  const workspaceColumns = database
    .prepare("PRAGMA table_info(career_workspaces)")
    .all() as Array<{ name: string }>;
  if (!workspaceColumns.some((column) => column.name === "revision")) {
    database.exec(
      "ALTER TABLE career_workspaces ADD COLUMN revision INTEGER NOT NULL DEFAULT 0",
    );
  }

  const assessmentColumns = database
    .prepare("PRAGMA table_info(competency_assessments)")
    .all() as Array<{ name: string; notnull: number }>;
  const assessmentStatusColumn = assessmentColumns.find(
    (column) => column.name === "assessment_status",
  );
  const assessmentLevelColumn = assessmentColumns.find(
    (column) => column.name === "level",
  );
  if (!assessmentStatusColumn || assessmentLevelColumn?.notnull === 1) {
    const legacyStatusExpression = assessmentStatusColumn
      ? "assessment_status"
      : "'assessed'";
    database.exec(`
      ALTER TABLE competency_assessments
        RENAME TO competency_assessments_legacy;
      CREATE TABLE competency_assessments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        competency_name TEXT NOT NULL,
        assessment_status TEXT NOT NULL DEFAULT 'assessed',
        level TEXT,
        confidence REAL NOT NULL,
        reasoning TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE(user_id, competency_name)
      );
      INSERT INTO competency_assessments (
        id, user_id, competency_name, assessment_status, level, confidence,
        reasoning, evidence_json, created_at
      )
      SELECT
        id, user_id, competency_name, ${legacyStatusExpression}, level,
        confidence, reasoning, evidence_json, created_at
      FROM competency_assessments_legacy;
      DROP TABLE competency_assessments_legacy;
      CREATE INDEX IF NOT EXISTS idx_competency_assessments_user
        ON competency_assessments(user_id);
    `);
  }
  return database;
}

export class SqliteUserDataRepository implements UserDataRepository {
  private readonly database = createDatabase();

  createUser(email: string, passwordHash: string): User {
    const now = new Date().toISOString();
    const user: User = {
      id: crypto.randomUUID(),
      email,
      createdAt: now,
      updatedAt: now,
    };
    this.database
      .prepare(
        `INSERT INTO users (id, email, password_hash, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(user.id, user.email, passwordHash, user.createdAt, user.updatedAt);
    return user;
  }

  findUserByEmail(email: string): StoredUser | null {
    const row = this.database
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;
    return row ? { ...toPublicUser(row), passwordHash: row.password_hash } : null;
  }

  findUserById(userId: string): User | null {
    const row = this.database
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(userId) as UserRow | undefined;
    return row ? toPublicUser(row) : null;
  }

  createSession(userId: string, tokenHash: string, expiresAt: string): void {
    this.database
      .prepare(
        `INSERT INTO auth_sessions (token_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .run(tokenHash, userId, expiresAt, new Date().toISOString());
  }

  findUserBySessionToken(tokenHash: string, now: string): User | null {
    this.database
      .prepare("DELETE FROM auth_sessions WHERE expires_at <= ?")
      .run(now);
    const row = this.database
      .prepare(
        `SELECT users.* FROM auth_sessions
         JOIN users ON users.id = auth_sessions.user_id
         WHERE auth_sessions.token_hash = ? AND auth_sessions.expires_at > ?`,
      )
      .get(tokenHash, now) as UserRow | undefined;
    return row ? toPublicUser(row) : null;
  }

  deleteSession(tokenHash: string): void {
    this.database
      .prepare("DELETE FROM auth_sessions WHERE token_hash = ?")
      .run(tokenHash);
  }

  saveWorkspace(
    userId: string,
    workspace: CareerWorkspaceSnapshot,
    expectedRevision?: number | null,
  ): WorkspaceSaveResult {
    const now = new Date().toISOString();
    const transaction = this.database.transaction((): WorkspaceSaveResult => {
      const existing = this.database
        .prepare("SELECT revision FROM career_workspaces WHERE user_id = ?")
        .get(userId) as { revision?: number } | undefined;
      const currentRevision = existing?.revision ?? 0;
      const decision = resolveWorkspaceWrite(currentRevision, expectedRevision);
      if (decision.status === "conflict") {
        return { status: "conflict", revision: decision.revision };
      }
      const nextRevision = decision.revision;
      this.database
        .prepare(
          `INSERT INTO career_workspaces (user_id, snapshot_json, updated_at, revision)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(user_id) DO UPDATE SET
             snapshot_json = excluded.snapshot_json,
             updated_at = excluded.updated_at,
             revision = excluded.revision`,
        )
        .run(userId, JSON.stringify(workspace), now, nextRevision);

      const profile = workspace.userProfile;
      const goal = workspace.selectedCareerGoal;
      if (profile && goal) {
        this.database
          .prepare(
            `INSERT INTO career_profiles (
              id, user_id, target_role, career_stage, profile_summary,
              strengths_json, weaknesses_json, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
              id = excluded.id,
              target_role = excluded.target_role,
              career_stage = excluded.career_stage,
              profile_summary = excluded.profile_summary,
              strengths_json = excluded.strengths_json,
              weaknesses_json = excluded.weaknesses_json,
              updated_at = excluded.updated_at`,
          )
          .run(
            profile.id,
            userId,
            goal.roleName,
            workspace.growthRoadmap?.currentStage ?? profile.careerState,
            profile.summary,
            JSON.stringify(profile.strengths),
            JSON.stringify(profile.weaknesses),
            profile.createdAt,
            now,
          );
      }

      const resume = workspace.resumeProfileDraft;
      const calibration = workspace.careerProfileCalibration;
      if (resume && calibration) {
        this.database
          .prepare("DELETE FROM resume_records WHERE user_id = ?")
          .run(userId);
        this.database
          .prepare(
            `INSERT INTO resume_records (
              id, user_id, file_name, file_url, raw_text,
              experience_facts_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            `${userId}:${resume.savedAt}`,
            userId,
            resume.fileName,
            null,
            calibration.rawResumeText,
            JSON.stringify(calibration.experienceFacts),
            resume.savedAt,
          );

        this.database
          .prepare("DELETE FROM competency_assessments WHERE user_id = ?")
          .run(userId);
        const insertAssessment = this.database.prepare(
          `INSERT INTO competency_assessments (
            id, user_id, competency_name, assessment_status, level,
            confidence, reasoning, evidence_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const assessment of calibration.abilityAssessments) {
          insertAssessment.run(
            `${userId}:${assessment.competencyId}`,
            userId,
            assessment.competency,
            assessment.assessmentStatus,
            assessment.level,
            assessment.confidence,
            assessment.reasoning,
            JSON.stringify(assessment.evidence),
            calibration.analyzedAt,
          );
        }
      }

      this.database
        .prepare("DELETE FROM growth_records WHERE user_id = ?")
        .run(userId);
      const insertGrowthRecord = this.database.prepare(
        `INSERT INTO growth_records (id, user_id, record_type, content_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      );
      for (const history of workspace.taskHistory) {
        if (history.event !== "completed" && history.event !== "feedback") continue;
        insertGrowthRecord.run(
          history.historyId,
          userId,
          "task-completion",
          JSON.stringify(history),
          history.recordedAt,
        );
      }
      for (const progress of workspace.abilityProgress) {
        insertGrowthRecord.run(
          `${userId}:ability:${progress.abilityId}:${progress.updatedAt}`,
          userId,
          "ability-change",
          JSON.stringify(progress),
          progress.updatedAt,
        );
      }

      return { status: "saved", revision: nextRevision };
    });
    return transaction();
  }

  loadWorkspaceRecord(userId: string): {
    workspace: CareerWorkspaceSnapshot;
    revision: number;
  } | null {
    const row = this.database
      .prepare(
        "SELECT snapshot_json, revision FROM career_workspaces WHERE user_id = ?",
      )
      .get(userId) as WorkspaceRow | undefined;
    if (!row) return null;
    try {
      return {
        workspace: JSON.parse(row.snapshot_json) as CareerWorkspaceSnapshot,
        revision: row.revision ?? 0,
      };
    } catch {
      return null;
    }
  }

  loadWorkspace(userId: string): CareerWorkspaceSnapshot | null {
    const row = this.database
      .prepare("SELECT snapshot_json FROM career_workspaces WHERE user_id = ?")
      .get(userId) as WorkspaceRow | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.snapshot_json) as CareerWorkspaceSnapshot;
    } catch {
      return null;
    }
  }

  insertTaskAttachment(record: TaskAttachmentRecord): void {
    this.database
      .prepare(
        `INSERT INTO task_attachments (
           id, user_id, file_name, mime_type, size_bytes, storage_path,
           extracted_text, parse_status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        record.id,
        record.userId,
        record.fileName,
        record.mimeType,
        record.sizeBytes,
        record.storagePath,
        record.extractedText,
        record.parseStatus,
        record.createdAt,
      );
  }

  findTaskAttachment(
    userId: string,
    attachmentId: string,
  ): TaskAttachmentRecord | null {
    const row = this.database
      .prepare(
        `SELECT * FROM task_attachments WHERE id = ? AND user_id = ?`,
      )
      .get(attachmentId, userId) as
      | {
          id: string;
          user_id: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          extracted_text: string;
          parse_status: string;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      storagePath: row.storage_path,
      extractedText: row.extracted_text,
      parseStatus: row.parse_status as TaskAttachmentRecord["parseStatus"],
      createdAt: row.created_at,
    };
  }

  listUserMemories(userId: string): UserMemory[] {
    const rows = this.database
      .prepare("SELECT * FROM user_memories WHERE user_id = ? ORDER BY importance DESC")
      .all(userId) as MemoryRow[];
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      memoryType: row.memory_type,
      content: JSON.parse(row.content_json) as unknown,
      importance: row.importance,
      createdAt: row.created_at,
    }));
  }

  countAIUsageRecords(
    userId: string,
    feature: AIUsageFeature,
    startAt: string,
    endAt: string,
  ): number {
    const row = this.database
      .prepare(
        `SELECT COUNT(*) AS count FROM ai_usage_records
         WHERE user_id = ? AND feature = ?
           AND created_at >= ? AND created_at < ?`,
      )
      .get(userId, feature, startAt, endAt) as { count: number };
    return row.count;
  }

  sumAIUsageTokens(userId: string, startAt: string, endAt: string): number {
    const row = this.database
      .prepare(
        `SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_usage_records
         WHERE user_id = ? AND created_at >= ? AND created_at < ?`,
      )
      .get(userId, startAt, endAt) as { total: number };
    return row.total;
  }

  reserveAIUsageRecord(
    record: AIUsageRecord,
    dailyLimit: number | null,
    startAt: string,
    endAt: string,
  ): boolean {
    const transaction = this.database.transaction(() => {
      if (dailyLimit !== null) {
        const count = this.countAIUsageRecords(
          record.userId,
          record.feature,
          startAt,
          endAt,
        );
        if (count >= dailyLimit) return false;
      }

      this.database
        .prepare(
          `INSERT INTO ai_usage_records (
            id, user_id, feature, status, input_tokens,
            output_tokens, total_tokens, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          record.id,
          record.userId,
          record.feature,
          record.status,
          record.inputTokens,
          record.outputTokens,
          record.totalTokens,
          record.createdAt,
        );
      return true;
    });
    return transaction.immediate();
  }

  updateAIUsageRecord(
    recordId: string,
    status: AIUsageStatus,
    usage: AIUsageTokenCount,
  ): void {
    this.database
      .prepare(
        `UPDATE ai_usage_records SET
          status = ?, input_tokens = ?, output_tokens = ?, total_tokens = ?
         WHERE id = ?`,
      )
      .run(
        status,
        usage.inputTokens,
        usage.outputTokens,
        usage.totalTokens,
        recordId,
      );
  }

  listAIUsageRecords(userId: string): AIUsageRecord[] {
    const rows = this.database
      .prepare(
        `SELECT * FROM ai_usage_records
         WHERE user_id = ? ORDER BY created_at DESC`,
      )
      .all(userId) as AIUsageRow[];
    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      feature: row.feature,
      status: row.status,
      inputTokens: row.input_tokens,
      outputTokens: row.output_tokens,
      totalTokens: row.total_tokens,
      createdAt: row.created_at,
    }));
  }
}

export const userDataRepository: UserDataRepository =
  new SqliteUserDataRepository();
