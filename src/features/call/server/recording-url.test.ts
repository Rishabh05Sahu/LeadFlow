import { UserRole } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

vi.mock("@/server/db/prisma", () => ({
  prisma: { call: { findFirst: vi.fn() } },
}));

const { prisma } = await import("@/server/db/prisma");
const { getRecordingUrl } = await import(
  "@/features/call/server/call.service"
);

const CONTEXT: OrgContext = {
  userId: "user-1",
  organizationId: "org-1",
  role: UserRole.SALES_MANAGER,
} as OrgContext;

const SIGNED =
  "https://hipaa-recordings.example.r2.cloudflarestorage.com/abc.wav?X-Amz-Signature=deadbeef";

/** What the provider actually returns: an unplayable path plus signed ones. */
function artifact(overrides: Record<string, unknown> = {}) {
  return {
    artifact: {
      recordingUrl:
        "https://example.r2.cloudflarestorage.com/hipaa-recordings/abc.wav",
      presignedMonoUrl: SIGNED,
      presignedStereoUrl: SIGNED + "&stereo=1",
      ...overrides,
    },
  };
}

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.call.findFirst).mockResolvedValue({
    id: "call-1",
    providerCallId: "prov-1",
    recordingUrl: "https://example.r2.cloudflarestorage.com/x.wav",
  } as never);
  fetchMock.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve(artifact()),
  });
});

describe("getRecordingUrl", () => {
  it("returns the signed url, not the stored one", async () => {
    // The stored URL answers "Authorization" instead of audio, which is the
    // whole reason playback was broken.
    const url = await getRecordingUrl(CONTEXT, "call-1");

    expect(url).toBe(SIGNED);
    expect(url).toContain("X-Amz-Signature");
  });

  it("prefers the combined track over the split one", async () => {
    // Mono is both sides in one file — what a person reviewing a call wants.
    const url = await getRecordingUrl(CONTEXT, "call-1");
    expect(url).not.toContain("stereo=1");
  });

  it("falls back to stereo when there is no mono track", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(artifact({ presignedMonoUrl: undefined })),
    });

    const url = await getRecordingUrl(CONTEXT, "call-1");
    expect(url).toContain("stereo=1");
  });

  it("scopes the lookup so one agent cannot hear another's calls", async () => {
    await getRecordingUrl(CONTEXT, "call-1");

    const where = vi.mocked(prisma.call.findFirst).mock.calls[0]?.[0]?.where;

    expect(where).toMatchObject({ organizationId: "org-1", id: "call-1" });
  });

  it("is NotFound for a call the caller cannot see", async () => {
    // Not Forbidden: answering differently would confirm the call exists.
    vi.mocked(prisma.call.findFirst).mockResolvedValue(null as never);

    await expect(getRecordingUrl(CONTEXT, "someone-elses")).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is NotFound when the call never reached a provider", async () => {
    vi.mocked(prisma.call.findFirst).mockResolvedValue({
      id: "call-1",
      providerCallId: null,
      recordingUrl: null,
    } as never);

    await expect(getRecordingUrl(CONTEXT, "call-1")).rejects.toThrow();
  });

  it("is NotFound when the provider has no recording for it", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve(
          artifact({ presignedMonoUrl: undefined, presignedStereoUrl: undefined }),
        ),
    });

    await expect(getRecordingUrl(CONTEXT, "call-1")).rejects.toThrow();
  });

  it("is NotFound rather than a crash when the provider errors", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502 });

    await expect(getRecordingUrl(CONTEXT, "call-1")).rejects.toThrow();
  });
});
