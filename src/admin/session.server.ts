import { useSession } from "@tanstack/react-start/server";

// Admin sessions: a 12-hour, HTTP-only, signed cookie holding the signed-in admin's email.
// Admin accounts are the ADMIN_LOGIN_EMAIL(_2…_4) / ADMIN_LOGIN_PASSWORD(_2…_4) environment
// variables; ADMIN_SESSION_SECRET (at least 32 characters) signs the cookie.

export function adminSession() {
  const password = process.env["ADMIN_SESSION_SECRET"];
  if (!password) throw new Error("Admin login is not configured");
  return useSession<{ email?: string }>({
    password,
    name: "tic-admin",
    maxAge: 60 * 60 * 12,
    cookie: { httpOnly: true, secure: true, sameSite: "lax", path: "/" },
  });
}

/** Emails allowed into /admin right now: removing an account's variables signs it out. */
export function adminEmails() {
  return ["", "_2", "_3", "_4"]
    .map((s) => (process.env[`ADMIN_LOGIN_EMAIL${s}`] ?? "").trim().toLowerCase())
    .filter(Boolean);
}

export async function requireAdmin() {
  const session = await adminSession();
  const email = (session.data.email ?? "").trim().toLowerCase();
  if (email && adminEmails().includes(email)) return email;
  throw Object.assign(new Error("Unauthorized"), { statusCode: 401 });
}
