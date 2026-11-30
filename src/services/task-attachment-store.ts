import "server-only";

import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";

import { randomUUID } from "node:crypto";

import type { TaskAttachmentRecord } from "@/data/user-data-repository";

/**
 * 任务产出附件的落盘位置。
 * 部署到阿里云后建议改成 OSS：只需要替换这个模块里的 save/read 两个函数，
 * 上层 Route Handler 与解析逻辑不变。
 */
export function getUploadRoot(): string {
  return resolve(process.env.CAREER_OS_UPLOAD_DIR ?? ".data/uploads");
}

export function buildAttachmentStoragePath(
  userId: string,
  attachmentId: string,
  fileName: string,
): string {
  const extension = extname(fileName).toLocaleLowerCase().slice(0, 10);
  return join(getUploadRoot(), userId, `${attachmentId}${extension}`);
}

export interface StoredTaskAttachment {
  record: TaskAttachmentRecord;
  attachmentId: string;
}

export function storeTaskAttachment(input: {
  userId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  buffer: Buffer;
  extractedText: string;
  parseStatus: TaskAttachmentRecord["parseStatus"];
}): StoredTaskAttachment {
  const attachmentId = `attachment_${randomUUID()}`;
  const storagePath = buildAttachmentStoragePath(
    input.userId,
    attachmentId,
    input.fileName,
  );
  mkdirSync(join(getUploadRoot(), input.userId), { recursive: true });
  writeFileSync(storagePath, input.buffer);
  return {
    attachmentId,
    record: {
      id: attachmentId,
      userId: input.userId,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      storagePath,
      extractedText: input.extractedText,
      parseStatus: input.parseStatus,
      createdAt: new Date().toISOString(),
    },
  };
}

/** 上传成功但入库失败时删掉落盘文件，避免留下孤儿文件。 */
export function deleteStoredAttachmentQuietly(storagePath: string): void {
  try {
    unlinkSync(storagePath);
  } catch (error) {
    console.warn("[TaskAttachment] 清理孤儿文件失败", storagePath, error);
  }
}

/** 附件访问只允许本人：storagePath 必须位于本人的上传目录内。 */
export function isOwnedStoragePath(
  userId: string,
  storagePath: string,
): boolean {
  const ownerRoot = resolve(join(getUploadRoot(), userId));
  const target = resolve(storagePath);
  return target === ownerRoot || target.startsWith(`${ownerRoot}/`);
}
