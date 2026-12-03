import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("server-only", () => ({}));

import * as Sentry from "@sentry/nextjs";
import { DELETE } from "@/app/api/auth/account/route";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import {
  getSupabaseAdminClient,
  getSupabaseServerClient,
} from "@/lib/supabase/server";

vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
}));

vi.mock("@/lib/auth/server-guard", () => ({
  verifyAuthToken: vi.fn(),
}));

const mockDeletePacksEq = vi.fn();
const mockDeleteRunsEq = vi.fn();
const mockDeleteProfilesEq = vi.fn();
const mockDeleteLedgerEq = vi.fn();
const mockDeleteTelemetryEq = vi.fn();
const mockAdminDeleteUser = vi.fn();

const mockSupabaseClient = {
  from: vi.fn((table: string) => {
    if (table === "user_quota_ledgers") {
      return {
        delete: vi.fn(() => ({
          eq: mockDeleteLedgerEq,
        })),
      };
    }
    if (table === "pilot_telemetry") {
      return {
        delete: vi.fn(() => ({
          eq: mockDeleteTelemetryEq,
        })),
      };
    }
    if (table === "user_study_packs") {
      return {
        delete: vi.fn(() => ({
          eq: mockDeletePacksEq,
        })),
      };
    }
    if (table === "user_runs") {
      return {
        delete: vi.fn(() => ({
          eq: mockDeleteRunsEq,
        })),
      };
    }
    if (table === "profiles") {
      return {
        delete: vi.fn(() => ({
          eq: mockDeleteProfilesEq,
        })),
      };
    }
    return {
      delete: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ error: null }),
      })),
    };
  }),
  auth: {
    admin: {
      deleteUser: mockAdminDeleteUser,
    },
  },
};

vi.mock("@/lib/supabase/server", () => ({
  isSupabaseServerConfigured: vi.fn(() => false),
  getSupabaseAdminClient: vi.fn(() => mockSupabaseClient),
  getSupabaseServerClient: vi.fn(() => mockSupabaseClient),
}));

describe("DELETE /api/auth/account", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test_service_role_key";

    mockDeletePacksEq.mockResolvedValue({ error: null });
    mockDeleteRunsEq.mockResolvedValue({ error: null });
    mockDeleteProfilesEq.mockResolvedValue({ error: null });
    mockDeleteLedgerEq.mockResolvedValue({ error: null });
    mockDeleteTelemetryEq.mockResolvedValue({ error: null });
    mockAdminDeleteUser.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("returns 401 UNAUTHORIZED when user is not authenticated", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: false,
      isGuest: true,
      tier: "guest",
      devMode: false,
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      ok: false,
      error: "UNAUTHORIZED",
    });
    expect(mockDeletePacksEq).not.toHaveBeenCalled();
    expect(mockDeleteRunsEq).not.toHaveBeenCalled();
    expect(mockDeleteProfilesEq).not.toHaveBeenCalled();
    expect(mockAdminDeleteUser).not.toHaveBeenCalled();
  });

  it("performs cascade deletion on user_study_packs, user_runs, profiles, and admin.deleteUser when authenticated", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_test_999", email: "student@example.com" } as any,
      token: "test-auth-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
      headers: {
        Authorization: "Bearer test-auth-token",
      },
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      message: "Account and associated data deleted successfully.",
    });

    expect(mockDeleteLedgerEq).toHaveBeenCalledWith("user_id", "user:user_test_999");
    expect(mockDeleteLedgerEq).toHaveBeenCalledWith("user_id", "user_test_999");
    expect(mockDeleteTelemetryEq).toHaveBeenCalledWith("user_id", "user_test_999");
    expect(mockDeletePacksEq).toHaveBeenCalledWith("user_id", "user_test_999");
    expect(mockDeleteRunsEq).toHaveBeenCalledWith("user_id", "user_test_999");
    expect(mockDeleteProfilesEq).toHaveBeenCalledWith("id", "user_test_999");
    expect(mockAdminDeleteUser).toHaveBeenCalledWith("user_test_999");
  });

  it("skips auth.admin.deleteUser if SUPABASE_SERVICE_ROLE_KEY is absent but cascades db records", async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_no_admin_key", email: "student2@example.com" } as any,
      token: "test-auth-token-2",
      tier: "contender",
      tierExpiresAt: null,
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockDeletePacksEq).toHaveBeenCalledWith("user_id", "user_no_admin_key");
    expect(mockDeleteRunsEq).toHaveBeenCalledWith("user_id", "user_no_admin_key");
    expect(mockDeleteProfilesEq).toHaveBeenCalledWith("id", "user_no_admin_key");
    expect(mockAdminDeleteUser).not.toHaveBeenCalled();
  });

  it("captures exception with Sentry and returns 500 when table deletion fails", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_fail_packs", email: "fail@example.com" } as any,
      token: "test-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    mockDeletePacksEq.mockResolvedValueOnce({
      error: new Error("Database foreign key lock failure"),
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("Failed to delete account. Please try again later.");
    expect(body.error).not.toContain("Database foreign key lock failure");

    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      { tags: { route: "api/auth/account" } }
    );
  });

  it("captures exception with Sentry and returns 500 when auth.admin.deleteUser fails", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_fail_admin", email: "adminfail@example.com" } as any,
      token: "test-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    mockAdminDeleteUser.mockResolvedValueOnce({
      error: new Error("Supabase auth admin error"),
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("Failed to delete account. Please try again later.");
    expect(body.error).not.toContain("Supabase auth admin error");

    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      { tags: { route: "api/auth/account" } }
    );
  });

  it("captures exception with Sentry and returns 500 when getSupabaseServerClient returns null", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_no_supabase", email: "nosupabase@example.com" } as any,
      token: "test-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    vi.mocked(getSupabaseAdminClient).mockReturnValueOnce(null);
    vi.mocked(getSupabaseServerClient).mockReturnValueOnce(null);

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.ok).toBe(false);
    expect(body.error).toBe("Failed to delete account. Please try again later.");
    expect(Sentry.captureException).toHaveBeenCalledWith(
      expect.any(Error),
      { tags: { route: "api/auth/account" } }
    );
  });

  it("succeeds when user_runs table is missing from schema cache (PGRST205)", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_missing_runs", email: "missingruns@example.com" } as any,
      token: "test-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    mockDeleteRunsEq.mockResolvedValueOnce({
      error: {
        code: "PGRST205",
        message: "Could not find the table 'public.user_runs' in the schema cache",
        details: null,
        hint: null,
      },
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({
      ok: true,
      message: "Account and associated data deleted successfully.",
    });
    expect(mockDeleteProfilesEq).toHaveBeenCalledWith("id", "user_missing_runs");
    expect(mockAdminDeleteUser).toHaveBeenCalledWith("user_missing_runs");
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("normalizes non-Error PostgREST failures on user_runs into Error for Sentry and returns 500", async () => {
    vi.mocked(verifyAuthToken).mockResolvedValueOnce({
      authenticated: true,
      user: { id: "user_runs_fk_err", email: "runserr@example.com" } as any,
      token: "test-token",
      tier: "contender",
      tierExpiresAt: null,
    });

    mockDeleteRunsEq.mockResolvedValueOnce({
      error: {
        code: "23503",
        message: "violates foreign key constraint",
      },
    });

    const request = new Request("http://localhost:3000/api/auth/account", {
      method: "DELETE",
    });

    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      ok: false,
      error: "Failed to delete account. Please try again later.",
    });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
    const [capturedErr, captureContext] = vi.mocked(Sentry.captureException).mock.calls[0];
    expect(capturedErr).toBeInstanceOf(Error);
    expect((capturedErr as Error).message).toContain("violates foreign key constraint");
    expect((capturedErr as Error).message).toContain("23503");
    expect(captureContext).toEqual({ tags: { route: "api/auth/account" } });
  });
});
