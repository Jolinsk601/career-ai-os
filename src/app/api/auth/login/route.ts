import {
  createUserSession,
  normalizeEmail,
  validateCredentials,
  verifyPassword,
} from "@/lib/auth";
import { userDataRepository } from "@/data/sqlite-user-data-repository";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const email = typeof body.email === "string" ? normalizeEmail(body.email) : "";
    const password = typeof body.password === "string" ? body.password : "";
    validateCredentials(email, password);
    const storedUser = userDataRepository.findUserByEmail(email);
    if (!storedUser || !verifyPassword(password, storedUser.passwordHash)) {
      return Response.json({ error: "邮箱或密码不正确。" }, { status: 401 });
    }
    const { passwordHash: _, ...user } = storedUser;
    void _;
    await createUserSession(user.id);
    return Response.json({ user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "登录失败。";
    return Response.json({ error: message }, { status: 400 });
  }
}
