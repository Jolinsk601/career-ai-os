import {
  parseTaskFeedbackAnalysisResponse,
  type TaskFeedbackAnalysisRequest,
} from "@/lib/task-feedback-contract";
import type {
  DailyTask,
  TaskFeedback,
  TaskFeedbackAnalysis,
} from "@/types/daily-task";
import type { TaskAgentContext } from "@/types/task-agent";

import { readAiClientError, AiClientError } from "@/lib/ai-client-error";

import type { TaskFeedbackService } from "./task-feedback-service";

export class HttpTaskFeedbackService implements TaskFeedbackService {
  async analyzeTaskFeedback(
    context: TaskAgentContext,
    task: DailyTask,
    feedback: TaskFeedback,
  ): Promise<TaskFeedbackAnalysis> {
    const request: TaskFeedbackAnalysisRequest = { context, task, feedback };
    try {
      const response = await fetch("/api/daily-tasks/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok) throw await readAiClientError(response);
      const payload = parseTaskFeedbackAnalysisResponse(
        (await response.json()) as unknown,
      );
      if (!payload) throw new Error("评审服务返回的数据无法识别，请稍后重试。");
      return payload.analysis;
    } catch (error) {
      // 不再静默回退本地 mock：兜底结果会被误当成 AI 评审。
      if (error instanceof AiClientError) throw error;
      if (error instanceof TypeError) {
        throw new AiClientError("无法连接评审服务，请检查网络后重试。", {
          code: "UNKNOWN",
        });
      }
      throw error;
    }
  }
}

export const httpTaskFeedbackService = new HttpTaskFeedbackService();
