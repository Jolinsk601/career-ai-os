import { requireCurrentUser } from "@/lib/auth";
import { evaluateCompetencyInDomainBatches } from "@/services/capability-assessment-orchestrator";
import {
  applyResumeAssessmentGuards,
  buildCareerProfileCalibration,
} from "@/services/career-profile-calibration-service";
import { deepSeekCompetencyReasoner } from "@/services/deepseek-competency-reasoner";
import { resumeAnalysisService } from "@/services/resume-analysis-service";
import { extractResumeDocument } from "@/services/resume-document-extractor";
import { httpStatusForAiCode } from "@/lib/ai-client-error";
import { aiGateway } from "@/services/ai-gateway";
import { AIUsageError } from "@/services/ai-usage-service";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";
import type { CareerGoal } from "@/types/career-goal";
import {
  getCareerCompetencyModel,
  getCareerCompetencyModelById,
} from "@/utils/careerCompetency";
import type { ResumeProfileDraft } from "@/types/career-profile";
import type { UserProfile } from "@/types/user-profile";

export const runtime = "nodejs";

function parseJsonField<T>(formData: FormData, name: string): T {
  const value = formData.get(name);
  if (typeof value !== "string") throw new Error(`请求缺少 ${name}。`);
  return JSON.parse(value) as T;
}

function getCompetencyRole(goal: CareerGoal): string {
  // 按归一化岗位名匹配，不要在代码里硬编码字符串比较：
  // 对外展示是“AI 产品经理”，数据里是“AI产品经理”，以后改名不能把这里弄坏。
  const byName = getCareerCompetencyModel(goal.roleName);
  if (byName) return byName.role;
  // 自定义目标不允许靠 templateGoalId 借用别的岗位模型（与 workspace 岗位校验保持一致）。
  if (goal.source !== "custom") {
    const byTemplate = goal.templateGoalId
      ? getCareerCompetencyModelById(goal.templateGoalId)
      : null;
    if (byTemplate) return byTemplate.role;
    const byGoal = goal.goalId
      ? getCareerCompetencyModelById(goal.goalId)
      : null;
    if (byGoal) return byGoal.role;
  }
  throw new Error(`暂未建立“${goal.roleName}”的职业胜任力模型。`);
}

export async function POST(request: Request): Promise<Response> {
  try {
    await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "简历分析请求格式无效。" }, { status: 400 });
  }

  try {
    const initialProfile = parseJsonField<UserProfile>(formData, "initialProfile");
    const selectedCareerGoal = parseJsonField<CareerGoal>(
      formData,
      "selectedCareerGoal",
    );
    const resume = parseJsonField<ResumeProfileDraft>(formData, "resume");
    const resumeFileValue = formData.get("resumeFile");
    const resumeFile = resumeFileValue instanceof File ? resumeFileValue : null;

    if (
      selectedCareerGoal.profileId !== initialProfile.id ||
      resume.profileId !== initialProfile.id ||
      resume.goalId !== selectedCareerGoal.goalId
    ) {
      return Response.json({ error: "职业画像、目标与简历不匹配。" }, { status: 400 });
    }

    const document = await extractResumeDocument({
      fileName: resume.fileName,
      fileType: resume.fileType,
      file: resumeFile,
      textContent: resume.textContent,
    });
    const principal = await resolveAIUsagePrincipal();
    const { experienceFacts, abilityAssessments } = await aiGateway.execute(
      principal,
      "resume_analysis",
      async () => {
        const facts = await resumeAnalysisService.analyzeResume(document.text);
        const role = getCompetencyRole(selectedCareerGoal);
        const assessments = await evaluateCompetencyInDomainBatches(
          { role, experience: facts },
          deepSeekCompetencyReasoner,
        );
        return { experienceFacts: facts, abilityAssessments: assessments };
      },
    );
    const guardedAssessments = applyResumeAssessmentGuards(
      abilityAssessments,
      initialProfile,
      resume.source === "text",
    );
    const calibration = buildCareerProfileCalibration(
      initialProfile,
      selectedCareerGoal,
      { ...resume, fileName: document.fileName, fileType: document.fileType },
      document.text,
      experienceFacts,
      guardedAssessments,
    );

    return Response.json({ calibration });
  } catch (error) {
    if (error instanceof AIUsageError) {
      console.error(`[career-profile] ${error.code}`);
      return Response.json(
        { success: false, error: error.code, message: error.message },
        { status: httpStatusForAiCode(error.code) },
      );
    }
    const message =
      error instanceof Error ? error.message : "职业画像分析失败。";
    console.error(`[career-profile] ${message}`);
    const isConfigurationError = message.includes("DEEPSEEK_API_KEY");
    return Response.json(
      { error: message, message },
      { status: isConfigurationError ? 503 : 422 },
    );
  }
}
