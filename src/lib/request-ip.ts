/**
 * 取客户端 IP 用于限流。
 *
 * 生产在 Nginx 之后：优先读 x-forwarded-for 的第一个地址（Nginx 会覆盖写入，
 * 不要信任客户端自己带的后续项）。本地开发没有代理时回落到 x-real-ip / unknown。
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export function normalizeIp(ip: string): string {
  return ip === "::1" || ip === "127.0.0.1" ? "127.0.0.1" : ip;
}
