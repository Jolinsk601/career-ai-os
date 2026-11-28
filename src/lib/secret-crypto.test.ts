import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type CryptoModule = typeof import("@/lib/secret-crypto");

process.env.CAREER_OS_SECRET_KEY = "test-master-key-for-unit-tests";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const {
  encryptSecret,
  decryptSecret,
  maskSecret,
  isSecretStorageConfigured,
} = (await jiti.import("@/lib/secret-crypto.ts")) as CryptoModule;

test("用户 Key 加密后能解回原文，且密文不包含明文", () => {
  const secret = "sk-live-1234567890abcdef";
  const cipher = encryptSecret(secret);
  assert.ok(cipher.startsWith("v1:"));
  assert.equal(cipher.includes(secret), false);
  assert.equal(cipher.includes("1234567890abcdef"), false);
  assert.equal(decryptSecret(cipher), secret);
});

test("同一明文两次加密结果不同（随机 IV），但都能解回", () => {
  const secret = "sk-test-abcdefgh";
  const first = encryptSecret(secret);
  const second = encryptSecret(secret);
  assert.notEqual(first, second);
  assert.equal(decryptSecret(first), secret);
  assert.equal(decryptSecret(second), secret);
});

test("密文被篡改时解密失败（GCM 认证失败），不会返回错误明文", () => {
  const cipher = encryptSecret("sk-tamper-check");
  const parts = cipher.split(":");
  const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${Buffer.from("evil").toString("base64url")}`;
  assert.throws(() => decryptSecret(tampered));
});

test("maskSecret 只暴露后 4 位，短 Key 全掩码", () => {
  assert.equal(maskSecret("sk-abcdefgh1234"), "****1234");
  assert.equal(maskSecret("abc"), "****");
});

test("主密钥未配置时拒绝加密（不退回明文）", () => {
  const saved = process.env.CAREER_OS_SECRET_KEY;
  delete process.env.CAREER_OS_SECRET_KEY;
  try {
    assert.equal(isSecretStorageConfigured(), false);
    assert.throws(() => encryptSecret("sk-any"), /CAREER_OS_SECRET_KEY/);
  } finally {
    process.env.CAREER_OS_SECRET_KEY = saved;
  }
});
