import { requireCurrentUser } from "@/lib/auth";
import {
  ModelSettingsError,
  aiModelSettingsService,
} from "@/services/ai-model-settings-service";
import { AIUsageError } from "@/services/ai-usage-service";

export const runtime = "nodejs";

function errorResponse(error: unknown): Response {
  if (error instanceof ModelSettingsError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: 400 },
    );
  }
  if (error instanceof AIUsageError) {
    return Response.json(
      { error: error.message, code: error.code },
      { status: 429 },
    );
  }
  return Response.json({ error: "模型设置请求失败。" }, { status: 500 });
}

export async function GET(): Promise<Response> {
  try {
    const user = await requireCurrentUser();
    return Response.json(await aiModelSettingsService.getView(user.id));
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return Response.json({ error: "请先登录。" }, { status: 401 });
    }
    return errorResponse(error);
  }
}

export async function PUT(request: Request): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "请求体必须是有效 JSON。" }, { status: 400 });
  }

  try {
    const providerId = typeof body.providerId === "string" ? body.providerId : "";
    const model = typeof body.model === "string" ? body.model : "";
    await aiModelSettingsService.saveSelection(user.id, providerId, model);
    return Response.json(await aiModelSettingsService.getView(user.id));
  } catch (error) {
    return errorResponse(error);
  }
}
