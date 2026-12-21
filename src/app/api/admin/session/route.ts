import { cookies } from "next/headers";
import { login, logout } from "@/lib/auth";
import { ADMIN_COOKIE, clientIp, cookieOptions, readJson, route } from "@/lib/http";
import { loginSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  const b = await readJson(req, loginSchema);
  const s = await login(b.email, b.password, clientIp(req));
  (await cookies()).set(ADMIN_COOKIE, s.token, { ...cookieOptions(s.maxAge), sameSite: "strict" });
});
export const DELETE = route(async () => {
  const jar = await cookies();
  await logout(jar.get(ADMIN_COOKIE)?.value);
  jar.delete(ADMIN_COOKIE);
});
