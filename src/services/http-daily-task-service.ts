import {
  parseDailyTaskGenerationResponse,
  type DailyTaskGenerationRequest,
} from "@/lib/daily-task-contract";
import type {
  DailyTaskGenerationResult,
  TaskAgentContext,
  TaskGenerationOptions,
} from "@/types/task-agent";

import { mockDailyTaskService, type DailyTaskService } from "./daily-task-service";

/** 浏览器侧适配器；API 不可用时回退到同阶段、Gap 约束的本地规则。 */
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
      if (!response.ok) {
        throw new Error(`Daily Task API 请求失败（HTTP ${response.status}）。`);
      }

      const payload = parseDailyTaskGenerationResponse(
        (await response.json()) as unknown,
      );
      if (!payload) throw new Error("Daily Task API 返回了无效数据。");
      return payload;
    } catch {
      return mockDailyTaskService.generateDailyTasks(context, options);
    }
  }
}

export const httpDailyTaskService = new HttpDailyTaskService();
