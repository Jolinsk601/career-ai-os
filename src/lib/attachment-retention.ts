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

export function isAttachmentExpired(
  createdAt: string,
  now: Date = new Date(),
  retentionDays = getAttachmentRetentionDays(),
): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  return created < Date.parse(retentionCutoffIso(now, retentionDays));
}
