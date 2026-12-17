function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

export function hasValidLocalOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const originUrl = new URL(origin);
    const requestUrl = new URL(request.url);
    if (!["http:", "https:"].includes(originUrl.protocol)) return false;
    if (originUrl.protocol !== requestUrl.protocol) return false;
    if (originUrl.port !== requestUrl.port) return false;
    return (
      originUrl.hostname === requestUrl.hostname ||
      (isLoopbackHostname(originUrl.hostname) &&
        isLoopbackHostname(requestUrl.hostname))
    );
  } catch {
    return false;
  }
}
