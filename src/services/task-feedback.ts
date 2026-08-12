import { httpTaskFeedbackService } from "./http-task-feedback-service";
import type { TaskFeedbackService } from "./task-feedback-service";

/** Task Evaluation Agent：只读取用户成果并输出内部结构化评估。 */
export const taskEvaluationAgent: TaskFeedbackService =
  httpTaskFeedbackService;

/** 兼容既有调用，后续页面优先使用 taskEvaluationAgent。 */
export const taskFeedbackService = taskEvaluationAgent;
