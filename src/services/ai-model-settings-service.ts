import "server-only";

import { userDataRepository } from "@/data/repository";
import { PLATFORM_KEY_MISSING_MESSAGE } from "@/lib/ai-client-error";
import { AIUsageError } from "@/services/ai-usage-service";
import type { AIUsagePrincipal } from "@/types/ai-usage";
import {
  DEFAULT_PROVIDER_ID,
  PROVIDER_DEFINITIONS,
  getProviderDefinition,
  hasPlatformKey,
  isProviderId,
  isValidModelId,
  type ProviderDefinition,
  type ProviderId,
} from "@/providers/model-catalog";
import {
  SecretKeyNotConfiguredError,
  encryptSecret,
  isSecretStorageConfigured,
} from "@/lib/secret-crypto";

export class ModelSettingsError extends Error {
  constructor(
    public readonly code:
      | "INVALID_PROVIDER"
      | "INVALID_MODEL"
      | "INVALID_KEY"
      | "KEY_STORAGE_UNAVAILABLE"
      | "PROVIDER_KEY_MISSING",
    message: string,
  ) {
    super(message);
    this.name = "ModelSettingsError";
  }
}

export interface ProviderPublicState {
  id: ProviderId;
  label: string;
  docsUrl: string;
  protocol: string;
  models: { id: string; label: string }[];
  defaultModel: string;
  /** 平台是否配了 Key（决定新用户能否零配置使用）。 */
  platformAvailable: boolean;
  /** 用户是否已保存自己的 Key。 */
  hasUserKey: boolean;
  /** 已保存时只返回后 4 位。 */
  keyLast4: string | null;
}

export interface ModelSettingsView {
  selected: { providerId: ProviderId; model: string };
  providers: ProviderPublicState[];
  /** 主密钥是否已配置；未配置时不允许保存用户 Key。 */
  canStoreUserKeys: boolean;
  defaultProviderId: ProviderId;
}

/** API Key 的形态校验：只允许可见 ASCII，禁止空白/换行，长度 8–300。 */
export function validateApiKeyFormat(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!/^[\x21-\x7e]{8,300}$/.test(trimmed)) {
    throw new ModelSettingsError(
      "INVALID_KEY",
      "API Key 格式不正确：应为 8–300 位可见字符，且不含空格或换行。",
    );
  }
  return trimmed;
}

export function resolveProviderOrThrow(providerId: string): ProviderDefinition {
  if (!isProviderId(providerId)) {
    throw new ModelSettingsError("INVALID_PROVIDER", "未知的模型供应商。");
  }
  const provider = getProviderDefinition(providerId);
  if (!provider) {
    throw new ModelSettingsError("INVALID_PROVIDER", "未知的模型供应商。");
  }
  return provider;
}

export function resolveModelOrThrow(
  provider: ProviderDefinition,
  model: string,
): string {
  const trimmed = model.trim();
  if (!isValidModelId(trimmed)) {
    throw new ModelSettingsError("INVALID_MODEL", "模型名称不合法。");
  }
  return trimmed;
}

export const aiModelSettingsService = {
  async getView(userId: string): Promise<ModelSettingsView> {
    const selection = await userDataRepository.loadAiSettings(userId);
    const keys = new Map(
      (await userDataRepository.listProviderKeys(userId)).map((item) => [
        item.providerId,
        item,
      ]),
    );
    const selectedProvider = selection?.providerId;
    const fallbackProvider =
      selectedProvider && isProviderId(selectedProvider)
        ? (selectedProvider as ProviderId)
        : DEFAULT_PROVIDER_ID;
    const fallbackModel =
      selection?.model ??
      getProviderDefinition(fallbackProvider)?.defaultModel ??
      "";

    return {
      selected: { providerId: fallbackProvider, model: fallbackModel },
      providers: PROVIDER_DEFINITIONS.map((provider) => ({
        id: provider.id,
        label: provider.label,
        docsUrl: provider.docsUrl,
        protocol: provider.protocol,
        models: provider.models.map((model) => ({ ...model })),
        defaultModel: provider.defaultModel,
        platformAvailable: hasPlatformKey(provider),
        hasUserKey: keys.has(provider.id),
        keyLast4: keys.get(provider.id)?.keyLast4 ?? null,
      })),
      canStoreUserKeys: isSecretStorageConfigured(),
      defaultProviderId: DEFAULT_PROVIDER_ID,
    };
  },

  async saveSelection(userId: string, providerId: string, model: string): Promise<void> {
    const provider = resolveProviderOrThrow(providerId);
    const validatedModel = resolveModelOrThrow(provider, model || provider.defaultModel);
    await userDataRepository.saveAiSettings(userId, provider.id, validatedModel);
  },

  async saveKey(userId: string, providerId: string, apiKey: string): Promise<{ keyLast4: string }> {
    const provider = resolveProviderOrThrow(providerId);
    if (!isSecretStorageConfigured()) {
      throw new ModelSettingsError(
        "KEY_STORAGE_UNAVAILABLE",
        "服务端未配置主密钥，暂时无法保存你的 API Key。",
      );
    }
    const validated = validateApiKeyFormat(apiKey);
    try {
      const encrypted = encryptSecret(validated);
      await userDataRepository.upsertProviderKey({
        userId,
        providerId: provider.id,
        encryptedKey: encrypted,
        keyLast4: validated.slice(-4),
      });
      return { keyLast4: validated.slice(-4) };
    } catch (error) {
      if (error instanceof SecretKeyNotConfiguredError) {
        throw new ModelSettingsError("KEY_STORAGE_UNAVAILABLE", error.message);
      }
      throw error;
    }
  },

  async deleteKey(userId: string, providerId: string): Promise<void> {
    const provider = resolveProviderOrThrow(providerId);
    await userDataRepository.deleteProviderKey(userId, provider.id);
  },

  /**
   * 只解析平台托管模型。不读取、不解密用户历史上保存的个人 API Key。
   */
  async resolveRuntimeForProvider(
    _userId: string | null,
    providerId: string,
  ): Promise<{ provider: ProviderDefinition; model: string; apiKey: string; keySource: "platform" }> {
    const provider = resolveProviderOrThrow(providerId);
    return resolvePlatformRuntime(provider);
  },

  /**
   * 本次调用固定走环境变量托管的平台模型，并计入每日额度。
   * 忽略用户保存的供应商选择和个人 API Key。
   */
  async resolveRuntime(
    _principal: AIUsagePrincipal,
  ): Promise<{
    provider: ProviderDefinition;
    model: string;
    apiKey: string;
    keySource: "platform";
  }> {
    const provider = getProviderDefinition(DEFAULT_PROVIDER_ID);
    if (!provider) {
      throw new ModelSettingsError("INVALID_PROVIDER", "默认模型供应商不可用。");
    }
    return resolvePlatformRuntime(provider);
  },
};

function resolvePlatformRuntime(provider: ProviderDefinition): {
  provider: ProviderDefinition;
  model: string;
  apiKey: string;
  keySource: "platform";
} {
  const platformKey = provider.platformKeyEnv
    ? process.env[provider.platformKeyEnv]?.trim()
    : "";
  if (!platformKey) {
    throw new AIUsageError("PROVIDER_KEY_MISSING", PLATFORM_KEY_MISSING_MESSAGE);
  }
  const envModel =
    provider.id === "deepseek" ? process.env.DEEPSEEK_MODEL?.trim() : "";
  return {
    provider,
    model: envModel || provider.defaultModel,
    apiKey: platformKey,
    keySource: "platform",
  };
}
