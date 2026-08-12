import { httpDailyTaskService } from "./http-daily-task-service";
import type { DailyTaskService } from "./daily-task-service";

/** Task Planner Agent：根据完整 CareerContext 规划当前阶段成长任务。 */
export const taskPlannerAgent: DailyTaskService = httpDailyTaskService;

/** 兼容既有调用，后续页面优先使用 taskPlannerAgent。 */
export const dailyTaskService = taskPlannerAgent;
