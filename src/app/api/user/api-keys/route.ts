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
  return Response.json({ error: "API Key 操作失败。" }, { status: 500 });
}

/** 保存或更新用户自己的 API Key。返回里只有后 4 位，绝不回传完整 Key。 */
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
    const apiKey = typeof body.apiKey === "string" ? body.apiKey : "";
    const result = await aiModelSettingsService.saveKey(user.id, providerId, apiKey);
    return Response.json({
      providerId,
      hasUserKey: true,
      keyLast4: result.keyLast4,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** 删除用户保存的 Key（删除后回落到平台 Key 或提示未配置）。 */
export async function DELETE(request: Request): Promise<Response> {
  let user;
  try {
    user = await requireCurrentUser();
  } catch {
    return Response.json({ error: "请先登录。" }, { status: 401 });
  }

  const providerId =
    new URL(request.url).searchParams.get("providerId")?.trim() ?? "";
  if (!providerId) {
    return Response.json({ error: "缺少 providerId。" }, { status: 400 });
  }
  try {
    await aiModelSettingsService.deleteKey(user.id, providerId);
    return Response.json({ providerId, hasUserKey: false, keyLast4: null });
  } catch (error) {
    return errorResponse(error);
  }
}
