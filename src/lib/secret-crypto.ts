// 注意：这是服务端工具（读取 CAREER_OS_SECRET_KEY），不要在客户端组件里 import。
// 之所以不写 "server-only"：需要单元测试直接调用加解密，server-only 在测试进程里不可解析。
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

/**
 * 用户自填 API Key 的服务端加密（AES-256-GCM）。
 *
 * 主密钥只来自环境变量 CAREER_OS_SECRET_KEY，不接受默认值：
 * 配置缺失时直接抛错、拒绝存储，而不是退回明文或写死密钥。
 * 生产环境应由密钥管理服务注入（阿里云 KMS / 环境变量）。
 */
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;

export class SecretKeyNotConfiguredError extends Error {
  constructor() {
    super(
      "缺少 CAREER_OS_SECRET_KEY，无法安全保存用户 API Key。请先在服务端配置主密钥。",
    );
    this.name = "SecretKeyNotConfiguredError";
  }
}

function getMasterKey(): Buffer {
  const raw = process.env.CAREER_OS_SECRET_KEY?.trim();
  if (!raw) throw new SecretKeyNotConfiguredError();
  // 支持任意长度字符串：统一用 SHA-256 派生成 32 字节，避免长度不足直接报错。
  return createHash("sha256").update(raw, "utf8").digest().subarray(0, KEY_BYTES);
}

export function isSecretStorageConfigured(): boolean {
  return Boolean(process.env.CAREER_OS_SECRET_KEY?.trim());
}

/** 返回 v1:<iv>:<tag>:<ciphertext>（base64url）。 */
export function encryptSecret(plaintext: string): string {
  const key = getMasterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

export function decryptSecret(payload: string): string {
  const [version, ivPart, tagPart, dataPart] = payload.split(":");
  if (version !== "v1" || !ivPart || !tagPart || !dataPart) {
    throw new Error("密钥密文格式无效。");
  }
  const key = getMasterKey();
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivPart, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/** 只保留后 4 位用于展示；长度不足时全掩码。 */
export function maskSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) return "****";
  return `****${trimmed.slice(-4)}`;
}
