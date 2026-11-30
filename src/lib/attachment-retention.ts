/**
 * 任务附件保留期（用户拍板 180 天，可配置）。
 *
 * 到期后的行为分两层：
 * 1) 下载：即使清理脚本还没跑到，超过保留期也直接 410，避免“已过期但还能下”；
 * 2) 清理：`npm run attachments:purge`（可挂 systemd timer / cron）删文件 + 删行。
 */
export const DEFAULT_ATTACHMENT_RETENTION_DAYS = 180;

export function getAttachmentRetentionDays(
  env: Record<string, string | undefined> = process.env,
): number {
  const value = Number(env.CAREER_OS_ATTACHMENT_RETENTION_DAYS);
  return Number.isInteger(value) && value > 0
    ? value
    : DEFAULT_ATTACHMENT_RETENTION_DAYS;
}

export function retentionCutoffIso(
  now: Date = new Date(),
  retentionDays = getAttachmentRetentionDays(),
): string {
  return new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
}

/** 到期前多少天开始提示（用户拍板：7 天，只提示、不提供续存）。 */
export const ATTACHMENT_EXPIRY_WARNING_DAYS = 7;

export type AttachmentExpiryStatus = "active" | "expiring_soon" | "expired";

export interface AttachmentExpiryInfo {
  /** 到期时间（ISO）。 */
  expiresAt: string;
  /** 今天到到期日还剩几天；已过期为 0 或负数。 */
  daysUntilExpiry: number;
  status: AttachmentExpiryStatus;
  /** 前端提示用的现成文案；未临期时为 null。 */
  message: string | null;
}

/**
 * 计算单个附件的到期信息。
 * 过期判定与下载 410 使用同一套规则（isAttachmentExpired），避免两处口径不一致。
 */
export function getAttachmentExpiry(
  createdAt: string,
  now: Date = new Date(),
  retentionDays = getAttachmentRetentionDays(),
): AttachmentExpiryInfo {
  const created = Date.parse(createdAt);
  const safeCreated = Number.isFinite(created) ? created : now.getTime();
  const expiresMs = safeCreated + retentionDays * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(expiresMs).toISOString();
  const dayMs = 24 * 60 * 60 * 1000;
  const daysUntilExpiry = Math.ceil((expiresMs - now.getTime()) / dayMs);

  if (now.getTime() >= expiresMs) {
    return {
      expiresAt,
      daysUntilExpiry: Math.min(0, daysUntilExpiry),
      status: "expired",
      message: "该附件已到期，无法下载。任务记录与评审结果仍然保留。",
    };
  }
  if (daysUntilExpiry <= ATTACHMENT_EXPIRY_WARNING_DAYS) {
    return {
      expiresAt,
      daysUntilExpiry,
      status: "expiring_soon",
      message: `该附件将在 ${daysUntilExpiry} 天后到期，到期后无法下载，请及时下载保存。`,
    };
  }
  return {
    expiresAt,
    daysUntilExpiry,
    status: "active",
    message: null,
  };
}

export function isAttachmentExpired(
  createdAt: string,
  now: Date = new Date(),
  retentionDays = getAttachmentRetentionDays(),
): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  return created < Date.parse(retentionCutoffIso(now, retentionDays));
}
