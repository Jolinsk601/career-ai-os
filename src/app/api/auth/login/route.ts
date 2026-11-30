import {
  createUserSession,
  normalizeEmail,
  validateCredentials,
  verifyPassword,
} from "@/lib/auth";
import { userDataRepository } from "@/data/repository";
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
    const gate = await rateLimitService.checkLogin({ ip, email });
    if (!gate.allowed) {
      return Response.json(
        { error: gate.message, code: gate.code },
        { status: 429, headers: { "Retry-After": String(gate.retryAfterSeconds) } },
      );
    }
    await rateLimitService.recordLoginAttempt(ip);

    const storedUser = await userDataRepository.findUserByEmail(email);
    if (!storedUser || !verifyPassword(password, storedUser.passwordHash)) {
      await rateLimitService.recordLoginFailure({ ip, email });
      return Response.json({ error: "邮箱或密码不正确。" }, { status: 401 });
    }
    const { passwordHash: _, ...user } = storedUser;
    void _;
    await rateLimitService.recordLoginSuccess({ ip, email });
    await createUserSession(user.id);
    return Response.json({ user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "登录失败。";
    return Response.json({ error: message }, { status: 400 });
  }
}
