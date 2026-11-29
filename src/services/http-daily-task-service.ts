import {
  parseDailyTaskGenerationResponse,
  type DailyTaskGenerationRequest,
} from "@/lib/daily-task-contract";
import type {
  DailyTaskGenerationResult,
  TaskAgentContext,
  TaskGenerationOptions,
} from "@/types/task-agent";

import { AiClientError, readAiClientError } from "@/lib/ai-client-error";

import type { DailyTaskService } from "./daily-task-service";

/** 浏览器侧适配器；接口失败时把错误交给页面，不再静默回退本地规则。 */
export class HttpDailyTaskService implements DailyTaskService {
  async generateDailyTasks(
    context: TaskAgentContext,
    options: TaskGenerationOptions,
  ): Promise<DailyTaskGenerationResult> {
    const request: DailyTaskGenerationRequest = { context, options };

    try {
      const response = await fetch("/api/daily-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) throw await readAiClientError(response);

      const payload = parseDailyTaskGenerationResponse(
        (await response.json()) as unknown,
      );
      if (!payload) throw new Error("任务服务返回的数据无法识别，请稍后重试。");
      return payload;
    } catch (error) {
      // 429（额度/Key 缺失）必须让用户看到，不得静默改用本地任务。
      if (error instanceof AiClientError) throw error;
      if (error instanceof TypeError) {
        throw new AiClientError("无法连接任务服务，请检查网络后重试。", {
          code: "UNKNOWN",
        });
      }
      throw error;
    }
  }
}

export const httpDailyTaskService = new HttpDailyTaskService();
