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

import {
  mockTaskFeedbackService,
  type TaskFeedbackService,
} from "./task-feedback-service";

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
      if (!response.ok) throw new Error("反馈分析请求失败。");
      const payload = parseTaskFeedbackAnalysisResponse(
        (await response.json()) as unknown,
      );
      if (!payload) throw new Error("反馈分析响应无效。");
      return payload.analysis;
    } catch {
      return mockTaskFeedbackService.analyzeTaskFeedback(context, task, feedback);
    }
  }
}

export const httpTaskFeedbackService = new HttpTaskFeedbackService();
