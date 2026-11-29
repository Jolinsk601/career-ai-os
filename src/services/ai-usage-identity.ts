import "server-only";

import { randomUUID } from "node:crypto";

import { cookies, headers } from "next/headers";

import { getCurrentUser } from "@/lib/auth";
import type { AIUsagePrincipal } from "@/types/ai-usage";

const GUEST_ID_COOKIE = "career_os_guest_id";
const GUEST_ID_DURATION_SECONDS = 365 * 24 * 60 * 60;

function getDeveloperEmails(): Set<string> {
  return new Set(
    (process.env.AI_GATEWAY_DEVELOPER_EMAILS ?? "")
      .split(",")
      .map((email) => email.trim().toLocaleLowerCase())
      .filter(Boolean),
  );
}

/** 取客户端 IP：优先 x-forwarded-for 第一段（Nginx 覆写），其次 x-real-ip。 */
async function getRequestIp(): Promise<string | null> {
  try {
    const headerStore = await headers();
    const forwarded = headerStore.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
    const realIp = headerStore.get("x-real-ip");
    return realIp?.trim() || null;
  } catch {
    return null;
  }
}

export async function resolveAIUsagePrincipal(): Promise<AIUsagePrincipal> {
  const user = await getCurrentUser();
  if (user) {
    return {
      id: user.id,
      userType: getDeveloperEmails().has(user.email.toLocaleLowerCase())
        ? "developer"
        : "user",
    };
  }

  const cookieStore = await cookies();
  let guestId = cookieStore.get(GUEST_ID_COOKIE)?.value;
  if (!guestId) {
    guestId = randomUUID();
    cookieStore.set(GUEST_ID_COOKIE, guestId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: GUEST_ID_DURATION_SECONDS,
    });
  }

  return {
    id: `guest:${guestId}`,
    userType: "guest",
    // 游客额度按 cookie 记，清 cookie 会重置；用 IP 再叠一层防刷（只对游客生效）。
    ip: await getRequestIp(),
  };
}
