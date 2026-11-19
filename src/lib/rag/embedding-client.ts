/**
 * Embedding Provider 抽象接口。
 * 之后想换智谱 / 换别家，只需要再实现一个 EmbeddingProvider，store.ts 和 retrieve.ts 都不用改。
 */
export interface EmbeddingProvider {
  readonly name: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}

const CLASSIC_BASE_URL = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const REQUEST_TIMEOUT_MS = 30_000;

/**
 * 阿里云百炼（DashScope）text-embedding-v4，走 OpenAI 兼容接口。
 *
 * 环境变量（写在 .env.local，不要写进代码）：
 *   DASHSCOPE_API_KEY      —— 必填，百炼 API Key
 *   DASHSCOPE_WORKSPACE_ID —— 选填，百炼工作空间 ID
 *   DASHSCOPE_REGION       —— 选填，默认 cn-beijing
 *   DASHSCOPE_BASE_URL     —— 选填，直接指定兼容模式地址（到 /compatible-mode/v1 为止），设置了就只用它
 *
 * 地址策略：设置了 DASHSCOPE_BASE_URL 就只用它；否则先试"工作空间专属地址"，
 * 如果连不上或返回 404，自动退回百炼的通用兼容地址 dashscope.aliyuncs.com。
 *
 * 官方限制：单条最多 8192 token、每批最多 10 条 —— 这里自动分批。
 */
export class DashScopeEmbeddingProvider implements EmbeddingProvider {
  readonly name = "dashscope-text-embedding-v4";
  readonly dimensions: number;
  private apiKey: string;
  private baseUrls: string[];
  private activeIndex = 0;
  private batchSize = 10;

  constructor(opts?: { dimensions?: number }) {
    // 知识卡检索用 512 维足够，存储和暴力匹配都更省。
    // 换维度必须整库重建索引，新旧维度的向量不能混用（retrieve 会做校验）。
    this.dimensions = opts?.dimensions ?? 512;

    const apiKey = process.env.DASHSCOPE_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("缺少 DASHSCOPE_API_KEY 环境变量，请先在 .env.local 里配置");
    }
    this.apiKey = apiKey;

    const override = process.env.DASHSCOPE_BASE_URL?.trim();
    const workspaceId = process.env.DASHSCOPE_WORKSPACE_ID?.trim();
    const region = process.env.DASHSCOPE_REGION?.trim() || "cn-beijing";

    if (override) {
      this.baseUrls = [override.replace(/\/+$/, "")];
    } else if (workspaceId) {
      this.baseUrls = [
        `https://${workspaceId}.${region}.maas.aliyuncs.com/compatible-mode/v1`,
        CLASSIC_BASE_URL,
      ];
    } else {
      this.baseUrls = [CLASSIC_BASE_URL];
    }
  }

  async embed(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      const vectors = await this.embedBatch(batch);
      results.push(...vectors);
    }
    return results;
  }

  private async embedBatch(batch: string[]): Promise<number[][]> {
    let lastError: unknown = null;

    for (let idx = this.activeIndex; idx < this.baseUrls.length; idx++) {
      const baseUrl = this.baseUrls[idx];
      const hasFallback = idx < this.baseUrls.length - 1;

      let res: Response;
      try {
        res = await this.postWithRetry(`${baseUrl}/embeddings`, batch);
      } catch (err) {
        // 网络层失败（域名解析不了 / 连不上 / 超时）：有备用地址就换下一个
        lastError = err;
        if (hasFallback) continue;
        throw new Error(`连接百炼 Embedding 接口失败：${String(err)}`);
      }

      if (res.status === 404 && hasFallback) {
        lastError = new Error(`${baseUrl} 返回 404`);
        continue;
      }

      if (!res.ok) {
        const errText = await res.text();
        if (res.status === 401 || res.status === 403) {
          throw new Error(
            `百炼返回 ${res.status}：API Key 无效，或这个 Key 所在的业务空间没有开通 text-embedding-v4。原始信息：${errText}`
          );
        }
        throw new Error(`百炼 Embedding 调用失败 (${res.status})：${errText}`);
      }

      this.activeIndex = idx; // 记住能用的地址，后面的批次直接用
      const data = (await res.json()) as { data: { embedding: number[]; index: number }[] };
      if (!Array.isArray(data.data) || data.data.length !== batch.length) {
        throw new Error(`百炼返回的向量数量（${data.data?.length ?? 0}）和输入条数（${batch.length}）不一致`);
      }
      // 按 index 排回输入顺序，不假设返回顺序一定和输入一致
      return [...data.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    }

    throw new Error(`所有百炼接口地址都不可用：${String(lastError)}`);
  }

  // 429 限流 / 5xx 服务端错误重试一次；其它情况直接返回给上层判断
  private async postWithRetry(url: string, batch: string[]): Promise<Response> {
    const doPost = () =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: "text-embedding-v4",
          input: batch,
          dimensions: this.dimensions,
          encoding_format: "float",
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

    const first = await doPost();
    if (first.status === 429 || first.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000));
      return doPost();
    }
    return first;
  }
}
