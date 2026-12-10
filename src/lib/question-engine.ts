import { questionBank } from "@/data/question-bank";
import { createStableId } from "@/lib/career-model-utils";
import type {
  CareerAnswer,
  ProfileAnalysisInput,
} from "@/types/career-analysis";
import type { CareerState } from "@/types/career-state";
import type {
  QuestionDefinition,
  QuestionnaireOutput,
  QuestionProgress,
  QuestionResponse,
  QuestionResponseValue,
  QuestionSession,
  QuestionSet,
} from "@/types/question";

export type QuestionEngineErrorCode =
  | "QUESTION_NOT_FOUND"
  | "INVALID_ANSWER"
  | "CURRENT_QUESTION_UNANSWERED"
  | "SESSION_ALREADY_COMPLETE";

export class QuestionEngineError extends Error {
  constructor(
    public readonly code: QuestionEngineErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "QuestionEngineError";
  }
}

export interface SaveAnswerInput {
  value: QuestionResponseValue;
  customInput?: string;
}

export function getQuestionSet(careerState: CareerState): QuestionSet {
  return questionBank[careerState];
}

export function getQuestions(
  careerState: CareerState,
): readonly QuestionDefinition[] {
  return getQuestionSet(careerState).questions;
}

export function createQuestionSession(
  careerState: CareerState,
  now = new Date().toISOString(),
): QuestionSession {
  return {
    id: createStableId("questions", `${careerState}:${now}`),
    careerState,
    currentQuestionIndex: 0,
    responses: {},
    status: "in-progress",
    startedAt: now,
    updatedAt: now,
    completedAt: null,
  };
}

export function getCurrentQuestion(
  session: QuestionSession,
): QuestionDefinition | null {
  if (session.status === "completed") return null;
  return getQuestions(session.careerState)[session.currentQuestionIndex] ?? null;
}

function isOtherOption(value: string): boolean {
  return value === "其他";
}

function validateAnswer(
  question: QuestionDefinition,
  input: SaveAnswerInput,
): void {
  const customInput = input.customInput?.trim() ?? "";

  if (question.questionType === "text") {
    if (typeof input.value !== "string" || input.value.trim().length === 0) {
      throw new QuestionEngineError("INVALID_ANSWER", "文本回答不能为空。");
    }
    return;
  }

  if (question.questionType === "single_choice") {
    if (typeof input.value !== "string") {
      throw new QuestionEngineError("INVALID_ANSWER", "单选题只能提交一个选项。");
    }

    const value = input.value.trim();
    const options = question.options ?? [];
    const isKnownOption = options.includes(value);
    const usesCustomValue = value.length === 0 || !isKnownOption || isOtherOption(value);

    if (options.length === 0) {
      if (!question.allowCustomInput || (value.length === 0 && customInput.length === 0)) {
        throw new QuestionEngineError("INVALID_ANSWER", "请填写自定义回答。");
      }
      return;
    }

    if (!isKnownOption && !question.allowCustomInput) {
      throw new QuestionEngineError("INVALID_ANSWER", "提交内容不在题目选项中。");
    }

    if (usesCustomValue && question.allowCustomInput && customInput.length === 0) {
      throw new QuestionEngineError("INVALID_ANSWER", "请填写自定义回答。");
    }

    return;
  }

  if (!Array.isArray(input.value)) {
    throw new QuestionEngineError("INVALID_ANSWER", "多选题需要提交选项数组。");
  }

  const selectedOptions = input.value.map((value) => value.trim()).filter(Boolean);
  const options = question.options ?? [];
  const unknownOptions = selectedOptions.filter((value) => !options.includes(value));

  if (unknownOptions.length > 0) {
    throw new QuestionEngineError("INVALID_ANSWER", "提交内容包含题目之外的选项。");
  }

  if (
    question.maxSelections !== undefined &&
    selectedOptions.length > question.maxSelections
  ) {
    throw new QuestionEngineError(
      "INVALID_ANSWER",
      `最多选择 ${question.maxSelections} 项。`,
    );
  }

  if (
    (selectedOptions.length === 0 || selectedOptions.some(isOtherOption)) &&
    (!question.allowCustomInput || customInput.length === 0)
  ) {
    throw new QuestionEngineError("INVALID_ANSWER", "请至少选择一项或填写自定义回答。");
  }
}

export function saveQuestionAnswer(
  session: QuestionSession,
  questionId: string,
  input: SaveAnswerInput,
  now = new Date().toISOString(),
): QuestionSession {
  const question = getQuestions(session.careerState).find(
    (candidate) => candidate.questionId === questionId,
  );

  if (!question) {
    throw new QuestionEngineError(
      "QUESTION_NOT_FOUND",
      `当前职业状态不存在问题：${questionId}`,
    );
  }

  validateAnswer(question, input);

  const response: QuestionResponse = {
    questionId,
    value: Array.isArray(input.value)
      ? input.value.map((value) => value.trim()).filter(Boolean)
      : input.value.trim(),
    customInput: input.customInput?.trim() || null,
    answeredAt: now,
  };

  return {
    ...session,
    responses: {
      ...session.responses,
      [questionId]: response,
    },
    updatedAt: now,
  };
}

/** 选填题可以不回答直接进入下一题。 */
export function skipOptionalQuestion(
  session: QuestionSession,
  now = new Date().toISOString(),
): QuestionSession {
  if (session.status === "completed") {
    throw new QuestionEngineError(
      "SESSION_ALREADY_COMPLETE",
      "问答会话已经完成。",
    );
  }

  const questions = getQuestions(session.careerState);
  const currentQuestion = questions[session.currentQuestionIndex];
  if (!currentQuestion?.optional) {
    throw new QuestionEngineError(
      "CURRENT_QUESTION_UNANSWERED",
      "这道题需要回答后才能继续。",
    );
  }

  const isLastQuestion = session.currentQuestionIndex >= questions.length - 1;
  return {
    ...session,
    currentQuestionIndex: isLastQuestion
      ? session.currentQuestionIndex
      : session.currentQuestionIndex + 1,
    status: isLastQuestion ? "completed" : "in-progress",
    updatedAt: now,
    completedAt: isLastQuestion ? now : null,
  };
}

export function moveToNextQuestion(
  session: QuestionSession,
  now = new Date().toISOString(),
): QuestionSession {
  if (session.status === "completed") {
    throw new QuestionEngineError(
      "SESSION_ALREADY_COMPLETE",
      "问答会话已经完成。",
    );
  }

  const questions = getQuestions(session.careerState);
  const currentQuestion = questions[session.currentQuestionIndex];

  if (!currentQuestion || !session.responses[currentQuestion.questionId]) {
    throw new QuestionEngineError(
      "CURRENT_QUESTION_UNANSWERED",
      "请先回答当前问题。",
    );
  }

  const isLastQuestion = session.currentQuestionIndex >= questions.length - 1;

  return {
    ...session,
    currentQuestionIndex: isLastQuestion
      ? session.currentQuestionIndex
      : session.currentQuestionIndex + 1,
    status: isLastQuestion ? "completed" : "in-progress",
    updatedAt: now,
    completedAt: isLastQuestion ? now : null,
  };
}

export function moveToPreviousQuestion(
  session: QuestionSession,
  now = new Date().toISOString(),
): QuestionSession {
  return {
    ...session,
    currentQuestionIndex: Math.max(0, session.currentQuestionIndex - 1),
    status: "in-progress",
    updatedAt: now,
    completedAt: null,
  };
}

export function getQuestionProgress(session: QuestionSession): QuestionProgress {
  const total = getQuestions(session.careerState).length;
  const answered = Object.keys(session.responses).length;

  return {
    current: Math.min(session.currentQuestionIndex + 1, total),
    total,
    answered,
    percent: total === 0 ? 0 : Math.round(answered / total * 100),
    isComplete: session.status === "completed",
  };
}

function normalizeResponseValue(response: QuestionResponse): QuestionResponseValue {
  if (Array.isArray(response.value)) {
    const standardValues = response.value.filter((value) => !isOtherOption(value));
    return response.customInput
      ? [...standardValues, response.customInput]
      : standardValues;
  }

  if ((response.value.length === 0 || isOtherOption(response.value)) && response.customInput) {
    return response.customInput;
  }

  if (response.value.length > 0 && response.customInput) {
    return `${response.value}；${response.customInput}`;
  }

  return response.value;
}

export function buildQuestionnaireOutput(
  session: QuestionSession,
): QuestionnaireOutput {
  const questions = getQuestions(session.careerState);
  const output: QuestionnaireOutput = {};

  for (const question of questions) {
    const response = session.responses[question.questionId];
    if (!response) continue;

    const value = normalizeResponseValue(response);
    for (const outputField of question.outputFields) {
      output[outputField] = value;
    }
  }

  return output;
}

function getTextValue(
  output: QuestionnaireOutput,
  field: keyof QuestionnaireOutput,
): string | undefined {
  const value = output[field];
  if (Array.isArray(value)) return value.join("、");
  return typeof value === "string" ? value : undefined;
}

function getStringArrayValue(
  output: QuestionnaireOutput,
  field: keyof QuestionnaireOutput,
): string[] | undefined {
  const value = output[field];
  return Array.isArray(value) ? value : undefined;
}

export function generateProfileAnalysisInput(
  session: QuestionSession,
): ProfileAnalysisInput {
  const questions = getQuestions(session.careerState);
  const output = buildQuestionnaireOutput(session);
  const answers: CareerAnswer[] = questions.flatMap((question) => {
    const response = session.responses[question.questionId];
    return response
      ? [{ questionId: question.questionId, value: normalizeResponseValue(response) }]
      : [];
  });

  return {
    careerState: session.careerState,
    answers,
    assetTarget: getTextValue(output, "assetTarget"),
    incomeExpectation: getTextValue(output, "incomeExpectation"),
    targetPeriod: getTextValue(output, "targetPeriod"),
    currentRole: getTextValue(output, "currentRole"),
    previousRole: getTextValue(output, "previousRole"),
    previousExperienceYears: getTextValue(output, "previousExperienceYears"),
    experienceHistory: getTextValue(output, "experienceHistory"),
    industryExperience: getTextValue(output, "industryExperience"),
    interestDirection: getStringArrayValue(output, "interestDirection"),
    dislikeDirection: getStringArrayValue(output, "dislikeDirection"),
    transferableAbility: getStringArrayValue(output, "transferableAbility"),
    careerObstacle: getStringArrayValue(output, "careerObstacle"),
    growthDirection: output.growthDirection
      ? Array.isArray(output.growthDirection)
        ? output.growthDirection
        : [output.growthDirection]
      : undefined,
    targetDirectionStatus: getTextValue(output, "targetDirectionStatus"),
    representativeAchievement: getTextValue(
      output,
      "representativeAchievement",
    ),
    leavingReason: getTextValue(output, "leavingReason"),
    jobSearchStatus: getTextValue(output, "jobSearchStatus"),
  };
}

/** 兼容早期调用名称。 */
export const buildProfileAnalysisInput = generateProfileAnalysisInput;

/** 返回题库结构问题；空数组表示通过完整性检查。 */
export function validateQuestionBank(): string[] {
  const issues: string[] = [];
  const questionIds = new Set<string>();

  for (const set of Object.values(questionBank)) {
    if (set.questions.length === 0) {
      issues.push(`${set.bankSegment} 没有问题。`);
    }

    for (const question of set.questions) {
      if (questionIds.has(question.questionId)) {
        issues.push(`问题 ID 重复：${question.questionId}`);
      }
      questionIds.add(question.questionId);

      if (question.outputFields.length === 0) {
        issues.push(`${question.questionId} 缺少 outputField。`);
      }

      const options = question.options ?? [];
      if (
        question.questionType !== "text" &&
        options.length === 0 &&
        !question.allowCustomInput
      ) {
        issues.push(`${question.questionId} 没有可提交的选项或自定义输入。`);
      }

      if (new Set(options).size !== options.length) {
        issues.push(`${question.questionId} 包含重复选项。`);
      }

      if (
        question.maxSelections !== undefined &&
        (question.questionType !== "multiple_choice" ||
          question.maxSelections < 1)
      ) {
        issues.push(`${question.questionId} 的最大选择数量配置无效。`);
      }
    }
  }

  return issues;
}
