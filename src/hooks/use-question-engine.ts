"use client";

import { useState } from "react";

import {
  createQuestionSession,
  generateProfileAnalysisInput,
  getCurrentQuestion,
  getQuestionProgress,
  moveToNextQuestion,
  moveToPreviousQuestion,
  saveQuestionAnswer,
  skipOptionalQuestion,
  type SaveAnswerInput,
} from "@/lib/question-engine";
import type { ProfileAnalysisInput } from "@/types/career-analysis";
import type { CareerState } from "@/types/career-state";
import type { QuestionSession } from "@/types/question";

export function useQuestionEngine() {
  const [session, setSession] = useState<QuestionSession | null>(null);
  const [profileInput, setProfileInput] =
    useState<ProfileAnalysisInput | null>(null);

  const startQuestionnaire = (careerState: CareerState) => {
    setSession(createQuestionSession(careerState));
    setProfileInput(null);
  };

  const submitCurrentAnswer = (input: SaveAnswerInput) => {
    if (!session) return;

    const currentQuestion = getCurrentQuestion(session);
    if (!currentQuestion) return;

    const answeredSession = saveQuestionAnswer(
      session,
      currentQuestion.questionId,
      input,
    );
    const nextSession = moveToNextQuestion(answeredSession);

    setSession(nextSession);
    if (nextSession.status === "completed") {
      setProfileInput(generateProfileAnalysisInput(nextSession));
    }
  };

  const skipCurrentQuestion = () => {
    if (!session) return;
    const nextSession = skipOptionalQuestion(session);
    setSession(nextSession);
    if (nextSession.status === "completed") {
      setProfileInput(generateProfileAnalysisInput(nextSession));
    }
  };

  const goToPreviousQuestion = () => {
    if (!session || session.currentQuestionIndex === 0) return;
    setSession(moveToPreviousQuestion(session));
  };

  const resetQuestionnaire = () => {
    setSession(null);
    setProfileInput(null);
  };

  return {
    session,
    currentQuestion: session ? getCurrentQuestion(session) : null,
    progress: session ? getQuestionProgress(session) : null,
    profileInput,
    startQuestionnaire,
    submitCurrentAnswer,
    skipCurrentQuestion,
    goToPreviousQuestion,
    resetQuestionnaire,
  };
}
