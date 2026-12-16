import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ useSession: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({ useSession: mocks.useSession }));
import { requireAdmin } from "@/admin/session.server";
beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("ADMIN_SESSION_SECRET", "test-only-session-secret-32-characters");
  vi.stubEnv("ADMIN_LOGIN_EMAIL", "owner@example.invalid");
  vi.stubEnv("ADMIN_LOGIN_EMAIL_2", "Manager@Example.invalid");
  mocks.useSession.mockResolvedValue({ data: {} });
});
it("allows a signed-in admin whose account is configured", async () => {
  mocks.useSession.mockResolvedValue({ data: { email: "owner@example.invalid" } });
  expect(await requireAdmin()).toBe("owner@example.invalid");
});
it("matches extra admin accounts case-insensitively", async () => {
  mocks.useSession.mockResolvedValue({ data: { email: "manager@example.invalid" } });
  expect(await requireAdmin()).toBe("manager@example.invalid");
});
it("signs out an admin whose account variables were removed", async () => {
  mocks.useSession.mockResolvedValue({ data: { email: "former@example.invalid" } });
  await expect(requireAdmin()).rejects.toThrow("Unauthorized");
});
it("denies signed-out callers", async () => {
  await expect(requireAdmin()).rejects.toThrow("Unauthorized");
});
it("refuses to run without a session secret", async () => {
  vi.stubEnv("ADMIN_SESSION_SECRET", "");
  await expect(requireAdmin()).rejects.toThrow("Admin login is not configured");
});
