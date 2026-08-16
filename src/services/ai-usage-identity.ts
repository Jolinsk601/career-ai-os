import "server-only";

import { randomUUID } from "node:crypto";

import { cookies } from "next/headers";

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

  return { id: `guest:${guestId}`, userType: "guest" };
}
