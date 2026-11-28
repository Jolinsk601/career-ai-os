import {
  createUserSession,
  hashPassword,
  normalizeEmail,
  validateCredentials,
} from "@/lib/auth";
import { userDataRepository } from "@/data/sqlite-user-data-repository";
import { getClientIp, normalizeIp } from "@/lib/request-ip";
import { rateLimitService } from "@/services/rate-limit-service";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const email = typeof body.email === "string" ? normalizeEmail(body.email) : "";
    const password = typeof body.password === "string" ? body.password : "";
    validateCredentials(email, password);

    const ip = normalizeIp(getClientIp(request));
    const gate = rateLimitService.checkRegister(ip);
    if (!gate.allowed) {
      return Response.json(
        { error: gate.message, code: gate.code },
        { status: 429, headers: { "Retry-After": String(gate.retryAfterSeconds) } },
      );
    }
    rateLimitService.recordRegisterAttempt(ip);

    if (userDataRepository.findUserByEmail(email)) {
      return Response.json({ error: "该邮箱已经注册，请直接登录。" }, { status: 409 });
    }
    const user = userDataRepository.createUser(email, hashPassword(password));
    await createUserSession(user.id);
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "注册失败。";
    return Response.json({ error: message }, { status: 400 });
  }
}
