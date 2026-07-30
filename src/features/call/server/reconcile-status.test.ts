import { CallStatus } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/prisma", () => ({
  prisma: { call: { updateMany: vi.fn() } },
}));

const { prisma } = await import("@/server/db/prisma");
const { reconcileCallStatus } = await import(
  "@/features/call/server/call-ingest.service"
);

const TRIAL_FAILURE = {
  providerCallId: "call_1",
  status: "ended",
  endedReason: "call.start.error-get-transport",
  endedMessage:
    "Couldn't Create Twilio Call. Twilio Error: The number +918982597809 is unverified.",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.call.updateMany).mockResolvedValue({ count: 1 } as never);
});

describe("reconcileCallStatus", () => {
  it("settles a call that died before it rang", async () => {
    // Without this the call sits at QUEUED forever — the exact symptom of a
    // number the carrier refuses.
    const result = await reconcileCallStatus(TRIAL_FAILURE);

    expect(result.failed).toBe(true);

    const args = vi.mocked(prisma.call.updateMany).mock.calls[0]?.[0];

    expect(args?.data).toMatchObject({
      status: CallStatus.FAILED,
      endedReason: "call.start.error-get-transport",
    });
  });

  it("stores the carrier's explanation where a person will read it", async () => {
    await reconcileCallStatus(TRIAL_FAILURE);

    const data = vi.mocked(prisma.call.updateMany).mock.calls[0]?.[0]?.data;

    expect(String((data as { notes?: string }).notes)).toContain("unverified");
  });

  it("never overwrites a call that already has its report", async () => {
    // The guard that makes a late or redelivered status update harmless.
    await reconcileCallStatus(TRIAL_FAILURE);

    const where = vi.mocked(prisma.call.updateMany).mock.calls[0]?.[0]?.where;
    const allowed = (where as { status?: { in?: CallStatus[] } }).status?.in;

    expect(allowed).toContain(CallStatus.QUEUED);
    expect(allowed).not.toContain(CallStatus.COMPLETED);
  });

  it("leaves an ordinary hang-up to its report", async () => {
    // A real conversation is settled by the report, which carries the
    // transcript, the outcome and the follow-up this path cannot know about.
    const result = await reconcileCallStatus({
      providerCallId: "call_2",
      status: "ended",
      endedReason: "customer-ended-call",
      endedMessage: null,
    });

    expect(result.failed).toBe(false);
    expect(prisma.call.updateMany).not.toHaveBeenCalled();
  });

  it("tracks a call that is still live", async () => {
    const result = await reconcileCallStatus({
      providerCallId: "call_3",
      status: "in-progress",
      endedReason: null,
      endedMessage: null,
    });

    expect(result.failed).toBe(false);

    const data = vi.mocked(prisma.call.updateMany).mock.calls[0]?.[0]?.data;

    expect(data).toMatchObject({ status: CallStatus.IN_PROGRESS });
  });

  it("does not report a redelivered failure as a fresh one", async () => {
    // Vapi retries. Releasing a campaign slot twice would dial two leads for
    // one finished call.
    vi.mocked(prisma.call.updateMany).mockResolvedValue({ count: 0 } as never);

    const result = await reconcileCallStatus(TRIAL_FAILURE);

    expect(result.failed).toBe(false);
  });

  it("stays quiet when the database is unavailable", async () => {
    // A webhook that throws makes the provider retry a message that can never
    // succeed, so a failure here has to be swallowed.
    vi.mocked(prisma.call.updateMany).mockRejectedValue(new Error("db down"));

    await expect(reconcileCallStatus(TRIAL_FAILURE)).resolves.toEqual({
      failed: false,
    });
  });

  it("ignores a status it has no opinion about", async () => {
    const result = await reconcileCallStatus({
      providerCallId: "call_4",
      status: "forwarding",
      endedReason: null,
      endedMessage: null,
    });

    expect(result.failed).toBe(false);
    expect(prisma.call.updateMany).not.toHaveBeenCalled();
  });
});
