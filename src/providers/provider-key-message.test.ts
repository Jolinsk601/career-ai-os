import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type CatalogModule = typeof import("@/providers/model-catalog");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { buildMissingProviderKeyMessage, getProviderDefinition } =
  (await jiti.import("@/providers/model-catalog.ts")) as CatalogModule;

test("缺 DeepSeek 的 Key 时不能建议“改用 DeepSeek”（BUG-COPY-01）", () => {
  const message = buildMissingProviderKeyMessage(getProviderDefinition("deepseek")!);
  assert.match(message, /填写你的 DeepSeek Key/);
  assert.match(message, /联系管理员配置平台 Key/);
  assert.equal(message.includes("改用 DeepSeek"), false);
  // 整句里不应出现“自指”的推荐
  assert.equal(/或临时改用/.test(message), false);
});

test("缺其他供应商的 Key 时才建议改用 DeepSeek", () => {
  for (const providerId of ["openai", "anthropic", "minimax", "openrouter", "gemini", "zhipu"]) {
    const message = buildMissingProviderKeyMessage(getProviderDefinition(providerId)!);
    assert.match(message, /临时改用 DeepSeek/, providerId);
    assert.equal(message.includes("联系管理员配置平台 Key"), false);
  }
});

test("默认供应商变化时提示跟着变，不会写死 DeepSeek", () => {
  const message = buildMissingProviderKeyMessage(
    getProviderDefinition("openai")!,
    "gemini",
  );
  assert.match(message, /临时改用 Gemini/);
  const selfMessage = buildMissingProviderKeyMessage(
    getProviderDefinition("gemini")!,
    "gemini",
  );
  assert.match(selfMessage, /填写你的 Gemini/);
  assert.equal(/临时改用/.test(selfMessage), false);
});
