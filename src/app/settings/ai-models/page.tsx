"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { BackButton } from "@/components/back-button";
import { DataPrivacyNote } from "@/components/data-privacy-note";
import { withRequireAuth } from "@/components/require-auth";

interface ProviderModel {
  id: string;
  label: string;
}

interface ProviderState {
  id: string;
  label: string;
  docsUrl: string;
  protocol: string;
  models: ProviderModel[];
  defaultModel: string;
  platformAvailable: boolean;
  hasUserKey: boolean;
  keyLast4: string | null;
}

interface ModelSettings {
  selected: { providerId: string; model: string };
  defaultProviderId: string;
  canStoreUserKeys: boolean;
  providers: ProviderState[];
}

type PageState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ready"; settings: ModelSettings };

interface ApiErrorPayload {
  error?: string;
  code?: string;
  message?: string;
}

/** 读取错误响应里的 code/message；429 额外解析 Retry-After 秒数。 */
async function toApiError(response: Response): Promise<Error & {
  code?: string;
  retryAfterSeconds?: number;
}> {
  const payload = (await response.json().catch(() => ({}))) as ApiErrorPayload;
  const error = new Error(
    payload.message ?? payload.error ?? `请求失败（${response.status}）`,
  ) as Error & { code?: string; retryAfterSeconds?: number };
  error.code = payload.code;
  const retryAfter = Number(response.headers.get("Retry-After"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    error.retryAfterSeconds = retryAfter;
  }
  return error;
}

async function readSettings(): Promise<ModelSettings> {
  const response = await fetch("/api/user/ai-settings", { cache: "no-store" });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as ModelSettings;
}

function formatError(error: unknown): string {
  if (!(error instanceof Error)) return "操作失败，请稍后重试。";
  const retryAfter = (error as Error & { retryAfterSeconds?: number })
    .retryAfterSeconds;
  return retryAfter
    ? `${error.message}（约 ${retryAfter} 秒后可再试）`
    : error.message;
}

function AiModelsSettingsPage() {
  const [pageState, setPageState] = useState<PageState>({ status: "loading" });
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let isCancelled = false;
    const load = async () => {
      setPageState({ status: "loading" });
      try {
        const settings = await readSettings();
        if (isCancelled) return;
        setPageState(
          settings.providers.length > 0
            ? { status: "ready", settings }
            : { status: "empty" },
        );
      } catch (error) {
        if (!isCancelled) {
          setPageState({ status: "error", message: formatError(error) });
        }
      }
    };
    void load();
    return () => {
      isCancelled = true;
    };
  }, [reloadToken]);

  const updateSettings = (settings: ModelSettings) =>
    setPageState({ status: "ready", settings });

  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f9fc] text-slate-950">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute -left-32 top-24 size-96 rounded-full bg-cyan-200/30 blur-3xl" />
        <div className="absolute -right-40 -top-28 size-[32rem] rounded-full bg-violet-200/35 blur-3xl" />
        <div className="absolute inset-0 bg-[linear-gradient(rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.03)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
      </div>

      <div className="relative mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 lg:px-10">
        <header className="flex items-center justify-between gap-3">
          <BackButton />
          <Link
            href="/"
            className="inline-flex h-10 items-center rounded-xl border border-white/90 bg-white/70 px-4 text-sm font-medium text-slate-600 shadow-sm backdrop-blur-xl transition hover:text-slate-950"
          >
            返回职业成长工作台
          </Link>
        </header>

        <section className="pb-4 pt-10 sm:pt-12">
          <p className="text-xs font-semibold tracking-[0.18em] text-blue-600">MODEL SETTINGS</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl">模型设置</h1>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-600">
            选择每次 AI 调用使用的供应商与模型。有平台额度的供应商可以直接用；
            没有平台额度的供应商需要填写你自己的 API Key。
          </p>
          <p className="mt-2 max-w-3xl text-xs leading-6 text-slate-500">
            切换只影响之后的调用，已有结论不会自动重算；能力 Gap、优先级、路线周期与能力等级由固定规则计算，不随模型变化。
            知识库检索固定使用阿里云百炼向量模型，不受这里的选择影响。
          </p>
          <DataPrivacyNote
            placement="modelSettings"
            className="mt-2 max-w-3xl text-xs leading-6 text-slate-500"
          />
        </section>

        {pageState.status === "loading" ? (
          <section className="mt-6 flex min-h-[40vh] items-center justify-center rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl" aria-live="polite">
            <div>
              <span className="mx-auto block size-7 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
              <p className="mt-4 text-sm text-slate-500">正在读取模型设置…</p>
            </div>
          </section>
        ) : pageState.status === "empty" ? (
          <section className="mt-6 rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl">
            <h2 className="text-xl font-semibold tracking-tight">暂时没有可用的模型供应商</h2>
            <p className="mt-3 text-sm leading-7 text-slate-500">
              服务端还没有下发供应商列表。请稍后刷新；如果一直为空，请联系管理员检查模型配置。
            </p>
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white"
            >
              重新加载
            </button>
          </section>
        ) : pageState.status === "error" ? (
          <section className="mt-6 rounded-[2rem] border border-white bg-white/80 p-8 text-center shadow-xl shadow-slate-200/60 backdrop-blur-xl" role="alert">
            <h2 className="text-xl font-semibold tracking-tight">模型设置读取失败</h2>
            <p className="mt-3 text-sm leading-7 text-slate-500">{pageState.message}</p>
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              className="mt-6 inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white"
            >
              重新加载
            </button>
          </section>
        ) : (
          <SettingsContent
            settings={pageState.settings}
            onSettingsChange={updateSettings}
          />
        )}
      </div>
    </main>
  );
}

function SettingsContent({
  settings,
  onSettingsChange,
}: {
  settings: ModelSettings;
  onSettingsChange(settings: ModelSettings): void;
}) {
  const selectedProvider = settings.providers.find(
    (provider) => provider.id === settings.selected.providerId,
  );

  return (
    <div className="pb-16">
      <section className="mt-6 rounded-[1.75rem] border border-blue-100 bg-blue-50/70 p-5 sm:p-6" aria-labelledby="current-model-title">
        <h2 id="current-model-title" className="text-base font-semibold">当前使用</h2>
        <p className="mt-2 text-sm leading-7 text-slate-700">
          <strong className="text-slate-950">{selectedProvider?.label ?? settings.selected.providerId}</strong>
          <span className="mx-2 text-blue-200">·</span>
          <code className="rounded bg-white px-2 py-0.5 text-xs text-slate-700">{settings.selected.model}</code>
          <span className="mx-2 text-blue-200">·</span>
          {selectedProvider?.hasUserKey
            ? "使用你的 API Key"
            : selectedProvider?.platformAvailable
              ? "使用平台额度"
              : "尚未配置可用 Key"}
        </p>
        <p className="mt-2 text-xs leading-6 text-slate-500">
          {selectedProvider?.hasUserKey
            ? "调用会使用你自己的 API Key，不占平台额度，只做防滥用限速。"
            : selectedProvider?.platformAvailable
              ? "调用使用平台额度：登录用户每天 30 次；填写自己的 Key 不占平台额度。"
              : "当前供应商没有平台额度，需要先在下面填写你的 API Key 才能使用。"}
        </p>
      </section>

      <div className="mt-6 grid gap-5">
        {settings.providers.map((provider) => (
          <ProviderCard
            key={`${provider.id}:${provider.id === settings.selected.providerId ? settings.selected.model : ""}`}
            provider={provider}
            isSelected={provider.id === settings.selected.providerId}
            selectedModel={
              provider.id === settings.selected.providerId
                ? settings.selected.model
                : null
            }
            canStoreUserKeys={settings.canStoreUserKeys}
            onSettingsChange={onSettingsChange}
          />
        ))}
      </div>

      <ExportDataCard />
    </div>
  );
}

function ExportDataCard() {
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const downloadExport = async () => {
    if (status === "loading") return;
    setStatus("loading");
    setError(null);
    try {
      const response = await fetch("/api/user/export", { cache: "no-store" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
        };
        throw new Error(
          payload.message ?? payload.error ?? `导出失败（${response.status}）。`,
        );
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const matched = disposition.match(/filename="?([^";]+)"?/);
      const fileName =
        matched?.[1] ??
        `career-os-export-${new Date().toISOString().slice(0, 10)}.json`;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setStatus("success");
    } catch (downloadError) {
      setStatus("error");
      setError(
        downloadError instanceof Error
          ? downloadError.message
          : "导出失败，请稍后重试。",
      );
    }
  };

  return (
    <section className="mt-6 rounded-[1.75rem] border border-white bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-6" aria-labelledby="export-data-title">
      <h2 id="export-data-title" className="text-base font-semibold">导出我的数据</h2>
      <p className="mt-2 text-sm leading-7 text-slate-600">
        下载一份 JSON，包含你的职业画像、目标岗位、能力结果、成长路线、任务与成长记录、附件清单。
        不包含密码、登录会话和任何 API Key（明文、密文和后 4 位都不包含）。
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void downloadExport()}
          disabled={status === "loading"}
          className="inline-flex h-11 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {status === "loading" ? "正在生成导出文件…" : "导出我的数据"}
        </button>
        <span className="text-xs text-slate-500">
          数据量较小时直接下载；附件到期后只导出清单。
        </span>
      </div>
      <div className="mt-2 min-h-5" aria-live="polite">
        {status === "success" ? (
          <p className="text-xs font-medium text-emerald-700">导出文件已开始下载。</p>
        ) : null}
        {status === "error" && error ? (
          <p className="text-xs font-medium text-rose-600" role="alert">{error}</p>
        ) : null}
      </div>
    </section>
  );
}

type BusyAction = "select" | "key" | "delete" | "test" | null;

function ProviderCard({
  provider,
  isSelected,
  selectedModel,
  canStoreUserKeys,
  onSettingsChange,
}: {
  provider: ProviderState;
  isSelected: boolean;
  selectedModel: string | null;
  canStoreUserKeys: boolean;
  onSettingsChange(settings: ModelSettings): void;
}) {
  const initialModel = selectedModel ?? provider.defaultModel;
  const [modelChoice, setModelChoice] = useState(initialModel);
  const [customModel, setCustomModel] = useState(
    provider.models.some((model) => model.id === initialModel) ? "" : initialModel,
  );
  const [keyInput, setKeyInput] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<BusyAction>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const effectiveModel = customModel.trim() || modelChoice;

  const saveSelection = async () => {
    if (!effectiveModel || busy) return;
    setBusy("select");
    setNotice(null);
    try {
      const response = await fetch("/api/user/ai-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: provider.id, model: effectiveModel }),
      });
      if (!response.ok) throw await toApiError(response);
      onSettingsChange((await response.json()) as ModelSettings);
      setNotice({ tone: "success", text: "已设为当前模型，之后的 AI 调用会使用它。" });
    } catch (error) {
      setNotice({ tone: "error", text: formatError(error) });
    } finally {
      setBusy(null);
    }
  };

  const saveKey = async () => {
    if (!keyInput.trim() || busy) return;
    setBusy("key");
    setNotice(null);
    try {
      const response = await fetch("/api/user/api-keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: provider.id, apiKey: keyInput.trim() }),
      });
      if (!response.ok) throw await toApiError(response);
      const saved = (await response.json()) as {
        hasUserKey: boolean;
        keyLast4: string | null;
      };
      setKeyInput("");
      setShowKeyInput(false);
      onSettingsChange(await readSettings());
      setNotice({
        tone: "success",
        text: `已保存，页面只显示后 4 位${saved.keyLast4 ? `（****${saved.keyLast4}）` : ""}。`,
      });
    } catch (error) {
      setNotice({ tone: "error", text: formatError(error) });
    } finally {
      setBusy(null);
    }
  };

  const deleteKey = async () => {
    if (busy) return;
    setBusy("delete");
    setNotice(null);
    try {
      const response = await fetch(
        `/api/user/api-keys?providerId=${encodeURIComponent(provider.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw await toApiError(response);
      setConfirmDelete(false);
      onSettingsChange(await readSettings());
      setNotice({ tone: "success", text: "已删除保存的 API Key。" });
    } catch (error) {
      setNotice({ tone: "error", text: formatError(error) });
    } finally {
      setBusy(null);
    }
  };

  const testConnection = async () => {
    if (busy) return;
    setBusy("test");
    setNotice(null);
    try {
      const response = await fetch("/api/user/api-keys/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: provider.id }),
      });
      if (!response.ok) throw await toApiError(response);
      const result = (await response.json()) as {
        ok: boolean;
        model?: string;
        keySource?: "platform" | "user";
        latencyMs?: number;
        error?: string;
      };
      setNotice(
        result.ok
          ? {
              tone: "success",
              text: `连通正常：${result.model ?? effectiveModel}，${
                result.keySource === "user" ? "使用你的 Key" : "使用平台额度"
              }，${result.latencyMs ?? 0} ms。`,
            }
          : {
              tone: "error",
              text: result.error ?? "连接失败：Key 无效、额度不足或网络不可达。",
            },
      );
    } catch (error) {
      setNotice({ tone: "error", text: formatError(error) });
    } finally {
      setBusy(null);
    }
  };

  const canUseWithoutKey = provider.platformAvailable;

  return (
    <article className={`rounded-[1.75rem] border bg-white/85 p-5 shadow-[0_18px_45px_-30px_rgba(15,23,42,0.4)] backdrop-blur-xl sm:p-6 ${isSelected ? "border-blue-300 ring-4 ring-blue-100/70" : "border-white"}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold tracking-tight">{provider.label}</h3>
            {isSelected ? (
              <span className="rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">当前使用</span>
            ) : null}
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${provider.platformAvailable ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {provider.platformAvailable ? "平台额度可用" : "需填写你的 API Key"}
            </span>
          </div>
          <p className="mt-2 text-xs leading-6 text-slate-500">
            {provider.hasUserKey
              ? `已保存你的 Key：****${provider.keyLast4 ?? "****"}（调用时优先使用你的 Key）`
              : provider.platformAvailable
                ? "未填写自己的 Key，将使用平台额度。"
                : "尚未填写 Key，选择该供应商后 AI 调用会被拦截并提示填写。"}
          </p>
        </div>
        <a
          href={provider.docsUrl}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-xs font-semibold text-blue-600 hover:text-blue-700"
        >
          查看文档 ↗
        </a>
      </div>

      <div className="mt-5 grid gap-4 border-t border-slate-100 pt-5 lg:grid-cols-2">
        <section aria-labelledby={`model-${provider.id}`}>
          <h4 id={`model-${provider.id}`} className="text-xs font-semibold text-slate-700">模型</h4>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor={`model-select-${provider.id}`}>选择模型</label>
            <select
              id={`model-select-${provider.id}`}
              value={modelChoice}
              onChange={(event) => {
                setModelChoice(event.target.value);
                setCustomModel("");
              }}
              disabled={busy !== null}
              className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            >
              {provider.models.map((model) => (
                <option key={model.id} value={model.id}>{model.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void saveSelection()}
              disabled={busy !== null || !effectiveModel}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-slate-950 px-4 text-xs font-semibold text-white disabled:opacity-40"
            >
              {busy === "select" ? "保存中…" : isSelected ? "更新当前模型" : "设为当前模型"}
            </button>
          </div>
          <label htmlFor={`model-custom-${provider.id}`} className="mt-2 block text-[11px] text-slate-500">
            也可以填写模型名称（新模型上线、官方列表之外的模型）
            <input
              id={`model-custom-${provider.id}`}
              value={customModel}
              onChange={(event) => setCustomModel(event.target.value)}
              placeholder={`默认 ${provider.defaultModel}`}
              maxLength={120}
              disabled={busy !== null}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
            />
          </label>
        </section>

        <section aria-labelledby={`key-${provider.id}`}>
          <h4 id={`key-${provider.id}`} className="text-xs font-semibold text-slate-700">你的 API Key</h4>
          {!canStoreUserKeys ? (
            <p className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-5 text-amber-800">
              服务端还没有配置密钥加密主密钥，暂时不能保存用户 Key。请先使用平台额度可用的供应商。
            </p>
          ) : provider.hasUserKey && !showKeyInput ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
                ****{provider.keyLast4 ?? "****"}
              </span>
              <button
                type="button"
                onClick={() => setShowKeyInput(true)}
                disabled={busy !== null}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 disabled:opacity-40"
              >
                重新填写
              </button>
              {confirmDelete ? (
                <>
                  <button
                    type="button"
                    onClick={() => void deleteKey()}
                    disabled={busy !== null}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    {busy === "delete" ? "删除中…" : "确认删除"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={busy !== null}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy !== null}
                  className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 disabled:opacity-40"
                >
                  删除
                </button>
              )}
            </div>
          ) : (
            <div className="mt-2">
              <label htmlFor={`key-input-${provider.id}`} className="sr-only">API Key</label>
              <input
                id={`key-input-${provider.id}`}
                type="password"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                placeholder={`粘贴 ${provider.label} 的 API Key（8–300 位）`}
                autoComplete="off"
                spellCheck={false}
                disabled={busy !== null}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveKey()}
                  disabled={busy !== null || keyInput.trim().length === 0}
                  className="rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  {busy === "key" ? "保存中…" : "保存 Key"}
                </button>
                {provider.hasUserKey ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowKeyInput(false);
                      setKeyInput("");
                    }}
                    disabled={busy !== null}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
                  >
                    取消
                  </button>
                ) : null}
                <span className="text-[11px] text-slate-400">Key 只提交给服务端加密保存，页面只显示后 4 位。</span>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void testConnection()}
              disabled={busy !== null || (!provider.hasUserKey && !canUseWithoutKey)}
              className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700 disabled:opacity-40"
            >
              {busy === "test" ? "测试中…" : "测试连通性"}
            </button>
            <span className="text-[11px] leading-5 text-slate-400">测试会真实调用一次该供应商。</span>
          </div>
        </section>
      </div>

      <div className="mt-4 min-h-5" aria-live="polite">
        {notice ? (
          <p className={`text-xs leading-6 ${notice.tone === "success" ? "text-emerald-700" : "text-rose-600"}`} role={notice.tone === "error" ? "alert" : "status"}>
            {notice.text}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export default withRequireAuth(AiModelsSettingsPage);
