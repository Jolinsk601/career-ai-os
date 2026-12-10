"use client";

import { useState, type FormEvent } from "react";

import type { SaveAnswerInput } from "@/lib/question-engine";
import type {
  QuestionDefinition,
  QuestionProgress,
  QuestionResponse,
  QuestionResponseValue,
} from "@/types/question";

interface QuestionCardProps {
  question: QuestionDefinition;
  response?: QuestionResponse;
  progress: QuestionProgress;
  onNext: (input: SaveAnswerInput) => void;
  onPrevious: () => void;
  onSkip?: () => void;
}

const questionTypeLabels: Record<QuestionDefinition["questionType"], string> = {
  single_choice: "单选",
  multiple_choice: "多选",
  text: "文本回答",
};

export function QuestionCard({
  question,
  response,
  progress,
  onNext,
  onPrevious,
  onSkip,
}: QuestionCardProps) {
  const [value, setValue] = useState<QuestionResponseValue>(
    response?.value ?? (question.questionType === "multiple_choice" ? [] : ""),
  );
  const [customInput, setCustomInput] = useState(response?.customInput ?? "");
  const [error, setError] = useState<string | null>(null);
  const options = question.options ?? [];
  const selectedOptions = Array.isArray(value) ? value : [];
  const selectedValue = typeof value === "string" ? value : "";
  const isLastQuestion = progress.current === progress.total;

  const toggleOption = (option: string) => {
    if (selectedOptions.includes(option)) {
      setValue(selectedOptions.filter((item) => item !== option));
      setError(null);
      return;
    }
    if (
      question.maxSelections !== undefined &&
      selectedOptions.length >= question.maxSelections
    ) {
      setError(`最多选择 ${question.maxSelections} 项，也可以在下方补充。`);
      return;
    }
    setValue([...selectedOptions, option]);
    setError(null);
  };

  const selectOption = (option: string) => {
    setValue(option);
    setError(null);
  };

  const updateCustomInput = (nextValue: string) => {
    setCustomInput(nextValue);
    setError(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      if (question.questionType === "single_choice" && options.length === 0) {
        onNext({ value: customInput });
        return;
      }

      onNext({
        value,
        customInput: customInput || undefined,
      });
    } catch (caughtError) {
      setError(
        caughtError instanceof Error ? caughtError.message : "回答保存失败，请重试。",
      );
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[2rem] border border-white/90 bg-white/75 p-3 shadow-[0_24px_70px_-30px_rgba(30,41,59,0.28)] backdrop-blur-2xl sm:p-5"
    >
      <div className="rounded-[1.5rem] border border-slate-100 bg-white p-5 sm:p-7">
        <div className="flex items-center justify-between gap-4">
          <span className="rounded-full bg-blue-50 px-3 py-1.5 text-[11px] font-semibold text-blue-600">
            {questionTypeLabels[question.questionType]}
            {question.maxSelections ? ` · 最多选${question.maxSelections}项` : ""}
          </span>
          <span className="text-xs font-medium tabular-nums text-slate-400">
            {progress.current} / {progress.total}
          </span>
        </div>

        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500 transition-[width] duration-300"
            style={{ width: `${progress.current / progress.total * 100}%` }}
          />
        </div>

        <fieldset className="mt-7">
          <legend className="text-balance text-xl font-semibold leading-8 tracking-tight text-slate-900 sm:text-2xl">
            {question.questionText}
          </legend>

          {question.questionType === "text" ? (
            <textarea
              value={selectedValue}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              rows={5}
              autoFocus
              placeholder="请输入你的回答"
              className="mt-6 w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3.5 text-sm leading-7 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
            />
          ) : options.length > 0 ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {options.map((option) => {
                const isSelected =
                  question.questionType === "multiple_choice"
                    ? selectedOptions.includes(option)
                    : selectedValue === option;

                return (
                  <label
                    key={option}
                    className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-500 ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/70 font-medium text-blue-950"
                        : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type={
                        question.questionType === "multiple_choice"
                          ? "checkbox"
                          : "radio"
                      }
                      name={question.questionId}
                      value={option}
                      checked={isSelected}
                      onChange={() =>
                        question.questionType === "multiple_choice"
                          ? toggleOption(option)
                          : selectOption(option)
                      }
                      className="sr-only"
                    />
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center border ${
                        question.questionType === "multiple_choice"
                          ? "rounded-md"
                          : "rounded-full"
                      } ${
                        isSelected
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-slate-300 bg-white text-transparent"
                      }`}
                      aria-hidden="true"
                    >
                      <svg viewBox="0 0 16 16" fill="none" className="size-3">
                        <path
                          d="m4 8 2.5 2.5L12 5"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <span>{option}</span>
                  </label>
                );
              })}
            </div>
          ) : null}

          {question.allowCustomInput && question.questionType !== "text" ? (
            <div className="mt-4">
              <label
                htmlFor={`${question.questionId}-custom`}
                className="mb-2 block text-xs font-medium text-slate-500"
              >
                {options.length === 0 ? "你的回答" : "其他补充（可选）"}
              </label>
              <input
                id={`${question.questionId}-custom`}
                type="text"
                value={customInput}
                onChange={(event) => updateCustomInput(event.target.value)}
                autoFocus={options.length === 0}
                placeholder="请输入自定义回答"
                className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
              />
            </div>
          ) : null}
        </fieldset>

        <div className="mt-4 min-h-6" aria-live="polite">
          {error ? (
            <p className="text-xs font-medium text-rose-600" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={onPrevious}
            disabled={progress.current === 1}
            className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-35"
          >
            上一题
          </button>
          {question.optional && onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              className="inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-medium text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
            >
              跳过
            </button>
          ) : null}
          <button
            type="submit"
            className="group inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-slate-950"
          >
            {isLastQuestion ? "完成问答" : "下一题"}
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            >
              <path
                d="M4 10h12m-4.5-4.5L16 10l-4.5 4.5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </form>
  );
}
