/**
 * 支持的模型供应商登记表。
 *
 * 接口地址与默认模型均按各家官方文档核对（2026-11）：
 * - DeepSeek  https://api-docs.deepseek.com/api/create-chat-completion/
 * - OpenAI    https://platform.openai.com/docs/api-reference/chat/create
 * - Anthropic https://docs.anthropic.com/en/api/messages
 * - MiniMax   https://platform.minimaxi.com/document 对话 ChatCompletion v2
 * - OpenRouter https://openrouter.ai/docs/api-reference/chat/send-chat-completion-request
 * - Gemini    https://ai.google.dev/api/generate-content
 * - 智谱 GLM  https://docs.bigmodel.cn/
 *
 * 模型列表只放“官方文档里出现的稳定模型名 + 界面展示名”，用户也可以填自定义模型名，
 * 因此不要把这里当成白名单去拒绝新模型。
 */
export type ProviderId =
  | "deepseek"
  | "openai"
  | "anthropic"
  | "minimax"
  | "openrouter"
  | "gemini"
  | "zhipu";

export type ProviderProtocol =
  | "openai-chat"
  | "anthropic-messages"
  | "gemini-generate";

export interface ProviderModelOption {
  id: string;
  label: string;
}

export interface ProviderDefinition {
  id: ProviderId;
  label: string;
  protocol: ProviderProtocol;
  /** 官方文档地址，前端“查看文档”用。 */
  docsUrl: string;
  /** 平台 Key 的环境变量名；为空表示平台不提供 Key，必须用户自填。 */
  platformKeyEnv: string | null;
  defaultModel: string;
  models: ProviderModelOption[];
}

export const PROVIDER_DEFINITIONS: readonly ProviderDefinition[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    protocol: "openai-chat",
    docsUrl: "https://api-docs.deepseek.com/api/create-chat-completion/",
    platformKeyEnv: "DEEPSEEK_API_KEY",
    defaultModel: "deepseek-chat",
    models: [
      { id: "deepseek-chat", label: "DeepSeek Chat" },
      { id: "deepseek-reasoner", label: "DeepSeek Reasoner" },
    ],
  },
  {
    id: "openai",
    label: "ChatGPT（OpenAI）",
    protocol: "openai-chat",
    docsUrl: "https://platform.openai.com/docs/api-reference/chat/create",
    platformKeyEnv: null,
    defaultModel: "gpt-4.1-mini",
    models: [
      { id: "gpt-4.1-mini", label: "GPT-4.1 mini" },
      { id: "gpt-4.1", label: "GPT-4.1" },
    ],
  },
  {
    id: "anthropic",
    label: "Claude（Anthropic）",
    protocol: "anthropic-messages",
    docsUrl: "https://docs.anthropic.com/en/api/messages",
    platformKeyEnv: null,
    defaultModel: "claude-sonnet-4-5-20250929",
    models: [
      { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5" },
      { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
    ],
  },
  {
    id: "minimax",
    label: "MiniMax",
    protocol: "openai-chat",
    docsUrl: "https://platform.minimaxi.com/document",
    platformKeyEnv: null,
    defaultModel: "MiniMax-M2",
    models: [
      { id: "MiniMax-M2", label: "MiniMax M2" },
      { id: "MiniMax-Text-01", label: "MiniMax Text 01" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    protocol: "openai-chat",
    docsUrl: "https://openrouter.ai/docs/api-reference/chat/send-chat-completion-request",
    platformKeyEnv: null,
    defaultModel: "openai/gpt-4.1-mini",
    models: [
      { id: "openai/gpt-4.1-mini", label: "OpenAI GPT-4.1 mini" },
      { id: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5" },
      { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    ],
  },
  {
    id: "gemini",
    label: "Gemini（Google）",
    protocol: "gemini-generate",
    docsUrl: "https://ai.google.dev/api/generate-content",
    platformKeyEnv: null,
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
    ],
  },
  {
    id: "zhipu",
    label: "智谱 GLM",
    protocol: "openai-chat",
    docsUrl: "https://docs.bigmodel.cn/",
    platformKeyEnv: null,
    defaultModel: "glm-4.6",
    models: [
      { id: "glm-4.6", label: "GLM-4.6" },
      { id: "glm-4.5-air", label: "GLM-4.5 Air" },
    ],
  },
] as const;

export const DEFAULT_PROVIDER_ID: ProviderId = "deepseek";

const byId = new Map<ProviderId, ProviderDefinition>(
  PROVIDER_DEFINITIONS.map((provider) => [provider.id, provider]),
);

export function getProviderDefinition(
  providerId: string,
): ProviderDefinition | null {
  return byId.get(providerId as ProviderId) ?? null;
}

export function isProviderId(value: unknown): value is ProviderId {
  return typeof value === "string" && byId.has(value as ProviderId);
}

/** 模型名允许自定义，但必须是有限长度的可见字符，避免被当作 URL/头注入。 */
export function isValidModelId(model: string): boolean {
  return /^[A-Za-z0-9._:\/-]{1,120}$/.test(model.trim());
}

/**
 * 缺少 API Key 时的提示文案。
 *
 * 注意（BUG-COPY-01）：只有“缺的不是默认供应商”时才建议改用默认供应商；
 * 如果缺的就是默认供应商（DeepSeek），再说“改用 DeepSeek”就是自指、不可执行。
 */
export function buildMissingProviderKeyMessage(
  provider: Pick<ProviderDefinition, "id" | "label">,
  defaultProviderId: ProviderId = DEFAULT_PROVIDER_ID,
): string {
  if (provider.id === defaultProviderId) {
    return `还没有配置「${provider.label}」的 API Key，请到模型设置填写你的 ${provider.label} Key，或联系管理员配置平台 Key。`;
  }
  const fallbackLabel =
    getProviderDefinition(defaultProviderId)?.label ?? "默认模型";
  return `还没有配置「${provider.label}」的 API Key，请在模型设置里填写，或临时改用 ${fallbackLabel}。`;
}

/** 平台是否提供了该供应商的 Key（决定用户是否必须自填）。 */
export function hasPlatformKey(provider: ProviderDefinition): boolean {
  if (!provider.platformKeyEnv) return false;
  return Boolean(process.env[provider.platformKeyEnv]?.trim());
}
