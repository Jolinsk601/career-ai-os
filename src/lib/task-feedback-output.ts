import { AIOutputInvalidError } from "@/services/ai-errors";
import type { LearningMode, TaskFeedbackAnalysis } from "@/types/daily-task";

/**
 * 任务评审的模型输出契约（唯一事实来源）。
 *
 * 背景：真实 DeepSeek 调用里 4 次有 3 次被 502 拦下，原因都是「契约校验」而不是
 * 模型没给结论：completionEvaluation 偶尔缺失，或文本超过解析器长度上限。
 * 因此这里把「提示词里的示例」和「解析/归一化规则」放在同一文件，避免两边漂移。
 */
export const TASK_FEEDBACK_OUTPUT_SPEC = [
  "只输出一个 JSON 对象，不要输出 Markdown、解释或嵌套包装。字段与类型严格如下：",
  '{"summary":"一句话总结本次提交（≤240字）",',
  '"completionAssessment":"completed | partial | not-completed",',
  '"completionEvaluation":"对完成情况的评价，字符串，≤400字",',
  '"difficulties":["困难或卡点"],',
  '"understandingAssessment":"对理解程度的评价，字符串，≤200字",',
  '"masteryStatus":"mastered | developing | needs-support",',
  '"knowledgeSupplement":["需要补充的知识点"],',
  '"abilityEvidence":["可核查的能力证据，逐条字符串"],',
  '"abilityChangeAssessment":"能力变化判断，字符串，≤240字",',
  '"strategyAdjustment":"策略调整建议，字符串，≤240字",',
  '"nextTaskSuggestion":"下一个任务建议，字符串，≤200字",',
  '"stageReady":false,',
  '"recommendedLearningMode":"qa | case-study | hands-on | null"}',
  "completionAssessment、completionEvaluation、summary、understandingAssessment、",
  "abilityChangeAssessment、strategyAdjustment、nextTaskSuggestion 为必填字符串；",
  "completionAssessment / masteryStatus / recommendedLearningMode 只能用上面的英文枚举，不要用中文；",
  "stageReady 必须是布尔值，证据不足时为 false。",
].join("\n");

export const TASK_FEEDBACK_FIELD_LIMITS = {
  summary: 240,
  completionEvaluation: 400,
  understandingAssessment: 200,
  abilityChangeAssessment: 240,
  strategyAdjustment: 240,
  nextTaskSuggestion: 200,
  maxArrayItems: 8,
} as const;

type CompletionAssessment = TaskFeedbackAnalysis["completionAssessment"];
type MasteryStatus = TaskFeedbackAnalysis["masteryStatus"];

export interface TaskFeedbackParseResult {
  analysis: TaskFeedbackAnalysis;
  /** 归一化/自动修复记录，用于脱敏日志与排查，不下发给用户。 */
  repairs: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, "");
}

/** 字段别名：模型偶尔改写字段名（驼峰/下划线/中文），按归一化 key 匹配。 */
const FIELD_ALIASES: Record<string, string[]> = {
  summary: ["summary", "tasksummary", "overview", "总结", "任务总结", "评审总结"],
  completionAssessment: [
    "completionassessment",
    "completionstatus",
    "completion",
    "status",
    "完成评估",
    "完成情况",
    "完成状态",
  ],
  completionEvaluation: [
    "completionevaluation",
    "completioncomment",
    "completioncommentary",
    "completionevaluationtext",
    "完成评价",
    "完成度评价",
    "完成情况评价",
    "评价",
  ],
  difficulties: ["difficulties", "difficulty", "challenges", "困难", "卡点"],
  understandingAssessment: [
    "understandingassessment",
    "understanding",
    "understandingevaluation",
    "理解评估",
    "理解程度",
  ],
  masteryStatus: ["masterystatus", "mastery", "masterylevel", "掌握程度", "掌握状态"],
  knowledgeSupplement: [
    "knowledgesupplement",
    "knowledgesupplements",
    "knowledgepoints",
    "知识补充",
  ],
  abilityEvidence: [
    "abilityevidence",
    "abilityevidences",
    "evidence",
    "能力证据",
  ],
  abilityChangeAssessment: [
    "abilitychangeassessment",
    "abilitychange",
    "能力变化",
    "能力变化评估",
  ],
  strategyAdjustment: [
    "strategyadjustment",
    "strategy",
    "调整建议",
    "策略调整",
  ],
  nextTaskSuggestion: [
    "nexttasksuggestion",
    "nexttask",
    "suggestion",
    "下一任务建议",
    "下一个任务建议",
  ],
  stageReady: ["stageready", "readyforstage", "阶段就绪", "是否就绪"],
  recommendedLearningMode: [
    "recommendedlearningmode",
    "learningmode",
    "recommendedmode",
    "推荐学习方式",
  ],
};

const COMPLETION_ALIASES: Record<string, CompletionAssessment> = {
  completed: "completed",
  complete: "completed",
  done: "completed",
  finished: "completed",
  pass: "completed",
  passed: "completed",
  完成: "completed",
  已完成: "completed",
  通过: "completed",
  已通过: "completed",
  达标: "completed",
  partial: "partial",
  partially: "partial",
  partiallycompleted: "partial",
  inprogress: "partial",
  part: "partial",
  部分: "partial",
  部分完成: "partial",
  进行中: "partial",
  notcompleted: "not-completed",
  notcomplete: "not-completed",
  incomplete: "not-completed",
  unfinished: "not-completed",
  fail: "not-completed",
  failed: "not-completed",
  notpassed: "not-completed",
  未完成: "not-completed",
  未通过: "not-completed",
  不通过: "not-completed",
  失败: "not-completed",
};

const MASTERY_ALIASES: Record<string, MasteryStatus> = {
  mastered: "mastered",
  master: "mastered",
  掌握: "mastered",
  已掌握: "mastered",
  熟练: "mastered",
  developing: "developing",
  developingstatus: "developing",
  发展中: "developing",
  初步掌握: "developing",
  部分掌握: "developing",
  needssupport: "needs-support",
  needshelp: "needs-support",
  weak: "needs-support",
  需要支持: "needs-support",
  不足: "needs-support",
};

const LEARNING_MODE_ALIASES: Record<string, LearningMode> = {
  qa: "qa",
  questionanswer: "qa",
  questionandanswer: "qa",
  问答: "qa",
  casestudy: "case-study",
  case: "case-study",
  案例: "case-study",
  handson: "hands-on",
  practice: "hands-on",
  practical: "hands-on",
  实操: "hands-on",
  实践: "hands-on",
};

const COMPLETION_LABELS: Record<CompletionAssessment, string> = {
  completed: "已完成",
  partial: "部分完成",
  "not-completed": "未完成",
};

function coerceText(value: unknown, depth = 0): string | null {
  if (typeof value === "string") {
    const text = value.trim();
    return text || null;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (depth >= 2) return null;
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => coerceText(item, depth + 1))
      .filter((item): item is string => Boolean(item));
    return parts.length > 0 ? parts.join("；") : null;
  }
  if (isRecord(value)) {
    for (const key of [
      "text",
      "content",
      "description",
      "evaluation",
      "reason",
      "comment",
      "value",
      "summary",
    ]) {
      const text = coerceText(value[key], depth + 1);
      if (text) return text;
    }
  }
  return null;
}

function coerceEnum<T extends string>(
  value: unknown,
  aliases: Record<string, T>,
): T | null {
  const text = coerceText(value);
  if (!text) return null;
  return aliases[normalizeKey(text).replace(/-/g, "")] ?? null;
}

function coerceBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1 ? true : value === 0 ? false : null;
  if (typeof value === "string") {
    const key = normalizeKey(value);
    if (["true", "yes", "y", "1", "是", "就绪"].includes(key)) return true;
    if (["false", "no", "n", "0", "否", "未就绪"].includes(key)) return false;
  }
  return null;
}

function coerceStringArray(value: unknown, maxItems: number): string[] | null {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) {
    return value
      .map((item) => coerceText(item))
      .filter((item): item is string => Boolean(item))
      .slice(0, maxItems);
  }
  const single = coerceText(value);
  // 模型偶尔把数组写成一句话；作为单项保留比整份判失败更合理。
  return single ? [single.slice(0, 400)] : [];
}

/** 找字段：先按别名精确匹配归一化 key，再退化为不区分大小写的包含匹配。 */
function findField(source: Record<string, unknown>, canonical: string): unknown {
  const aliases = FIELD_ALIASES[canonical] ?? [];
  const entries = Object.entries(source);
  for (const [key, value] of entries) {
    if (aliases.includes(normalizeKey(key))) return value;
  }
  for (const [key, value] of entries) {
    const normalized = normalizeKey(key);
    if (aliases.some((alias) => normalized.includes(alias))) return value;
  }
  return undefined;
}

/** 模型偶尔把结果包一层（{"analysis": {...}} / {"评审": {...}}），向下找两层。 */
function unwrapOutput(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new AIOutputInvalidError(
      "AI 返回的评审不是 JSON 对象，本次不计为评审通过，请稍后重试。",
      "invalid_structure",
      { field: "root", rawOutput: value },
    );
  }
  const hasCoreField = (record: Record<string, unknown>) =>
    findField(record, "completionAssessment") !== undefined ||
    findField(record, "completionEvaluation") !== undefined;
  if (hasCoreField(value)) return value;

  const candidates: Record<string, unknown>[] = [];
  for (const child of Object.values(value)) {
    if (isRecord(child)) candidates.push(child);
    else if (Array.isArray(child) && isRecord(child[0])) candidates.push(child[0]);
  }
  for (const child of candidates) {
    if (hasCoreField(child)) return child;
  }
  return value;
}

function clip(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join("")}…`;
}

/**
 * 宽容解析 + 自动修复。
 *
 * 原则：
 * 1. 能确定的（枚举大小写/中文别名、文本超长、数组写成字符串、包一层对象）自动归一化；
 * 2. 确定不了「是否通过」时绝不猜通过——completionAssessment 无法识别直接抛可重试错误；
 * 3. 缺失的说明类文本用中性、可核查的句子补齐，并记录 repairs，但不伪造能力证据。
 */
export function parseTaskFeedbackOutput(
  output: unknown,
  taskTitle: string,
): TaskFeedbackParseResult {
  const record = unwrapOutput(output);
  const repairs: string[] = [];

  const completionAssessment = coerceEnum(
    findField(record, "completionAssessment"),
    COMPLETION_ALIASES,
  );
  if (!completionAssessment) {
    throw new AIOutputInvalidError(
      "AI 返回的评审缺少可识别的完成情况（completionAssessment），本次不计为评审通过，请稍后重试。",
      "invalid_structure",
      { field: "completionAssessment", rawOutput: record },
    );
  }

  const rawEvaluation = coerceText(findField(record, "completionEvaluation"));
  const completionEvaluation = rawEvaluation
    ? clip(rawEvaluation, TASK_FEEDBACK_FIELD_LIMITS.completionEvaluation)
    : `本次提交判定为「${COMPLETION_LABELS[completionAssessment]}」；模型未单独给出完成评价。`;
  if (!rawEvaluation) repairs.push("completionEvaluation:missing");
  else if (rawEvaluation.length > TASK_FEEDBACK_FIELD_LIMITS.completionEvaluation) {
    repairs.push("completionEvaluation:clipped");
  }

  const rawSummary = coerceText(findField(record, "summary"));
  const summary = clip(
    rawSummary ??
      `任务“${taskTitle}”本次判定为「${COMPLETION_LABELS[completionAssessment]}」。`,
    TASK_FEEDBACK_FIELD_LIMITS.summary,
  );
  if (!rawSummary) repairs.push("summary:missing");

  const masteryStatus =
    coerceEnum(findField(record, "masteryStatus"), MASTERY_ALIASES) ?? "developing";
  if (!coerceEnum(findField(record, "masteryStatus"), MASTERY_ALIASES)) {
    repairs.push("masteryStatus:default-developing");
  }

  const rawStageReady = coerceBoolean(findField(record, "stageReady"));
  let stageReady = rawStageReady === true;
  if (rawStageReady === null) repairs.push("stageReady:default-false");
  if (completionAssessment !== "completed" && stageReady) {
    stageReady = false;
    repairs.push("stageReady:forced-false");
  }

  const text = (canonical: keyof typeof TASK_FEEDBACK_FIELD_LIMITS) => {
    const raw = coerceText(findField(record, canonical));
    if (!raw) {
      repairs.push(`${canonical}:missing`);
      return "";
    }
    const clipped = clip(raw, TASK_FEEDBACK_FIELD_LIMITS[canonical] as number);
    if (clipped !== raw) repairs.push(`${canonical}:clipped`);
    return clipped;
  };

  const array = (canonical: string) => {
    const parsed = coerceStringArray(
      findField(record, canonical),
      TASK_FEEDBACK_FIELD_LIMITS.maxArrayItems,
    );
    if (parsed === null) repairs.push(`${canonical}:missing`);
    return parsed ?? [];
  };

  return {
    analysis: {
      summary,
      completionAssessment,
      completionEvaluation,
      difficulties: array("difficulties"),
      understandingAssessment: text("understandingAssessment"),
      masteryStatus,
      knowledgeSupplement: array("knowledgeSupplement"),
      abilityEvidence: array("abilityEvidence"),
      abilityChangeAssessment: text("abilityChangeAssessment"),
      strategyAdjustment: text("strategyAdjustment"),
      nextTaskSuggestion: text("nextTaskSuggestion"),
      stageReady,
      recommendedLearningMode: coerceEnum(
        findField(record, "recommendedLearningMode"),
        LEARNING_MODE_ALIASES,
      ),
      source: "deepseek",
      analyzedAt: new Date().toISOString(),
    },
    repairs,
  };
}
