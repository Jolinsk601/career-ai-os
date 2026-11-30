"use client";

import { useSyncExternalStore } from "react";

import {
  getReassessmentReadiness,
  subscribeReassessmentReadiness,
  type ReassessmentReadiness,
} from "@/lib/reassessment-readiness";

export function useReassessmentReadiness(): ReassessmentReadiness | null {
  return useSyncExternalStore(
    subscribeReassessmentReadiness,
    getReassessmentReadiness,
    () => null,
  );
}
