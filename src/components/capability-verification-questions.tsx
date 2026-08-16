"use client";

import type {
  CapabilityAnswerResponse,
  CapabilityVerificationPrompt,
} from "@/types/capability-assessment";

interface VerificationQuestionProps {
  prompt: CapabilityVerificationPrompt;
  response: CapabilityAnswerResponse | undefined;
  onChange(response: CapabilityAnswerResponse): void;
}

function OpenQuestion({
  prompt,
  response,
  onChange,
  label,
  placeholder,
}: VerificationQuestionProps & { label: string; placeholder: string }) {
  return (
    <div className="rounded-2xl border border-white bg-white/65 p-4">
      <p className="text-xs font-semibold tracking-[0.12em] text-blue-600">{label}</p>
      <p className="mt-3 text-sm leading-7 text-slate-600">{prompt.scenario}</p>
      <h3 className="mt-3 text-base font-semibold text-slate-900">{prompt.prompt}</h3>
      <textarea
        rows={6}
        value={response?.content ?? ""}
        onChange={(event) => onChange({ content: event.target.value })}
        placeholder={placeholder}
        className="mt-4 w-full resize-y rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm leading-7 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
      />
    </div>
  );
}

export function ConceptQuestion({
  prompt,
  response,
  onChange,
}: VerificationQuestionProps) {
  return (
    <div className="rounded-2xl border border-white bg-white/65 p-4">
      <p className="text-xs font-semibold tracking-[0.12em] text-blue-600">
        CONCEPT UNDERSTANDING
      </p>
      <p className="mt-3 text-sm leading-7 text-slate-600">{prompt.scenario}</p>
      <h3 className="mt-3 text-base font-semibold text-slate-900">{prompt.prompt}</h3>
      <div className="mt-4 grid gap-3">
        {(prompt.options ?? []).map((option) => {
          const selected = response?.optionId === option.optionId;
          return (
            <button
              key={option.optionId}
              type="button"
              onClick={() =>
                onChange({ optionId: option.optionId, content: response?.content ?? "" })
              }
              className={`rounded-2xl border px-4 py-3 text-left text-sm leading-6 transition ${
                selected
                  ? "border-blue-500 bg-white text-blue-950 ring-4 ring-blue-100"
                  : "border-slate-100 bg-white/70 text-slate-600 hover:border-blue-200"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <label className="mt-4 block text-xs font-semibold text-slate-600">
        补充说明（可选）
        <textarea
          rows={3}
          value={response?.content ?? ""}
          onChange={(event) =>
            onChange({ optionId: response?.optionId, content: event.target.value })
          }
          placeholder="可以补充你的理解、应用场景或实际案例"
          className="mt-2 w-full resize-y rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-normal leading-6 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
        />
      </label>
    </div>
  );
}

export function SolutionQuestion(props: VerificationQuestionProps) {
  return (
    <OpenQuestion
      {...props}
      label="SOLUTION DESIGN"
      placeholder="请说明问题定义、方案结构、执行路径、关键风险和落地验证方式"
    />
  );
}

export function EvaluationQuestion(props: VerificationQuestionProps) {
  return (
    <OpenQuestion
      {...props}
      label="EVALUATION"
      placeholder="请说明评价目标、指标、所需数据、因果判断和后续迭代动作"
    />
  );
}

export function MetricQuestion(props: VerificationQuestionProps) {
  return (
    <OpenQuestion
      {...props}
      label="METRIC DESIGN"
      placeholder="请设计目标、过程、结果和异常指标，并说明指标关系与使用方式"
    />
  );
}
