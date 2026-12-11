import { requireCurrentUser } from "@/lib/auth";
import { aiUsageService } from "@/services/ai-usage-service";
import { resolveAIUsagePrincipal } from "@/services/ai-usage-identity";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  const principal = await resolveAIUsagePrincipal();
  const quota = await aiUsageService.getDailyQuota(principal);
  return Response.json({
    used: quota.used,
    limit: quota.limit ?? 30,
    remaining: quota.remaining ?? 30,
  });
}
