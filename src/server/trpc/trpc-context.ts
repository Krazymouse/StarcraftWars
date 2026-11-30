import type { CreateWSSContextFnOptions } from "@trpc/server/adapters/ws";
import type { CreateNextContextOptions } from "@trpc/server/src/adapters/next";
import type { Session } from "next-auth";
import { getToken } from "next-auth/jwt";

export async function createContext(opts: CreateNextContextOptions | CreateWSSContextFnOptions) {
  const req = "req" in opts ? opts.req : undefined;
  // WebSocket upgrades use a raw IncomingMessage, unlike Next.js API requests.
  // NextAuth v4 reads req.cookies, not the raw Cookie header.
  const cookies: Record<string, string> = Object.create(null);
  for (const entry of (req?.headers.cookie ?? "").split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 1) continue;
    const name = entry.slice(0, separator).trim();
    if (!name || Object.hasOwn(cookies, name)) continue;
    const value = entry.slice(separator + 1).trim();
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  const token = req
    ? await getToken({
        req: { headers: req.headers, cookies } as Parameters<typeof getToken>[0]["req"],
      })
    : null;
  const id = token?.id ?? token?.sub;
  const user = token && typeof id === "string" ? {
    id,
    name: token.name,
    email: token.email,
    image: token.picture,
  } : undefined;
  const session: Session | null = user && typeof token?.exp === "number"
    ? { user, expires: new Date(token.exp * 1000).toISOString() }
    : null;

  return { session, req, res: "res" in opts ? opts.res : undefined };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
