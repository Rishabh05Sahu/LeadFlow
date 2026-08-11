import { UserRole } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

/**
 * Two consultancies sharing one deployment.
 *
 * The failure this suite exists for is not subtle: until now the assistant
 * named one company in its prompt and every tenant borrowed it, so a second
 * consultancy's buyer would have been greeted by their competitor's name. That
 * is invisible in a single-tenant test and obvious to the person answering.
 *
 * The dialler is stubbed; everything else is the real code against real rows.
 */

interface Placed {
  toNumber: string;
  context: Record<string, unknown>;
  tenant: Record<string, unknown> | undefined;
}

const placed: Placed[] = [];

vi.mock("@/server/telephony/registry", () => ({
  getTelephonyProvider: () => ({
    id: "VAPI",
    isConfigured: () => true,
    placeCall: (input: {
      toNumber: string;
      context?: Record<string, unknown>;
      tenant?: Record<string, unknown>;
    }) => {
      placed.push({
        toNumber: input.toNumber,
        context: input.context ?? {},
        tenant: input.tenant,
      });
      return Promise.resolve({
        providerCallId: `t-${String(placed.length)}-${String(Math.round(performance.now() * 1000))}`,
        connected: false,
      });
    },
    verifyWebhook: () => true,
    parseWebhook: () => null,
  }),
  canDialFromApp: () => true,
}));

const { prisma } = await import("@/server/db/prisma");
const { placeAiCall } = await import("@/features/call/server/call.service");
const { startCampaign } = await import(
  "@/features/call/server/campaign.service"
);
const { searchProperties } = await import(
  "@/features/call/server/ai-tools.service"
);
const { tenantVoice } = await import(
  "@/features/call/server/tenant-voice.service"
);
const { updateVoiceIdentity } = await import(
  "@/features/organization/server/organization.service"
);

const orgIds: string[] = [];

interface Tenant {
  orgId: string;
  context: OrgContext;
  leadId: string;
}

/** Builds a consultancy with one callable lead and one listing. */
async function makeTenant(options: {
  name: string;
  currency?: string;
  agentName?: string | null;
  voiceId?: string | null;
  languages?: string[];
  assistantId?: string | null;
  phoneNumberId?: string | null;
  price?: bigint;
}): Promise<Tenant> {
  const stamp = `${String(Date.now())}-${String(Math.round(performance.now() * 1000))}`;

  const org = await prisma.organization.create({
    data: {
      name: options.name,
      slug: `t-${stamp}`,
      timezone: "Asia/Kolkata",
      // Open all day so the calling-hours gate never masks a branding failure.
      callingHoursStart: 0,
      callingHoursEnd: 24,
      currency: options.currency ?? "INR",
      voiceAgentName: options.agentName ?? null,
      voiceId: options.voiceId ?? null,
      voiceLanguages: options.languages ?? [],
      voiceAssistantId: options.assistantId ?? null,
      voicePhoneNumberId: options.phoneNumberId ?? null,
      users: {
        create: {
          email: `t-${stamp}@example.test`,
          name: "Tenant Admin",
          role: UserRole.ORG_ADMIN,
          passwordHash: "not-a-real-hash",
        },
      },
    },
    select: { id: true, users: { select: { id: true } } },
  });

  orgIds.push(org.id);

  const lead = await prisma.lead.create({
    data: {
      organizationId: org.id,
      name: "Test Buyer",
      phone: `+1555${stamp.slice(-7)}`,
    },
    select: { id: true },
  });

  await prisma.property.create({
    data: {
      organizationId: org.id,
      title: "Tenant Tower",
      slug: `prop-${stamp}`,
      location: "Vijay Nagar",
      city: "Indore",
      configuration: "2BHK",
      price: options.price ?? 6_500_000n,
      type: "APARTMENT",
      status: "AVAILABLE",
    },
  });

  return {
    orgId: org.id,
    leadId: lead.id,
    context: {
      userId: org.users[0]!.id,
      organizationId: org.id,
      role: UserRole.ORG_ADMIN,
    } as OrgContext,
  };
}

beforeEach(() => {
  placed.length = 0;
});

afterAll(async () => {
  // Deleted by set rather than one organization at a time. A loop here meant
  // ten round trips per tenant against a hosted database, which quietly grew
  // past the hook timeout as the suite gained scenarios — a green run reported
  // as a failure, and leaked rows left behind each time.
  const where = { organizationId: { in: orgIds } };

  await prisma.callCampaignEntry.deleteMany({ where });
  await prisma.callCampaign.deleteMany({ where });
  await prisma.campaignSchedule.deleteMany({ where });
  await prisma.call.deleteMany({ where });
  await prisma.leadActivity.deleteMany({ where });
  await prisma.task.deleteMany({ where });
  await prisma.appointment.deleteMany({ where });
  await prisma.property.deleteMany({ where });
  await prisma.lead.deleteMany({ where });
  await prisma.auditLog.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });

  await prisma.$disconnect();
});

describe("branding is never borrowed between tenants", () => {
  it("1. each consultancy's call carries its own company name", async () => {
    const skyline = await makeTenant({ name: "Skyline Realty" });
    const meridian = await makeTenant({ name: "Meridian Estates" });

    await placeAiCall(skyline.context, skyline.leadId);
    await placeAiCall(meridian.context, meridian.leadId);

    expect(placed[0]!.context.companyName).toBe("Skyline Realty");
    expect(placed[1]!.context.companyName).toBe("Meridian Estates");
  });

  it("2. one tenant's name never leaks into another's call", async () => {
    // The exact failure: a buyer greeted with a competitor's name.
    const skyline = await makeTenant({ name: "Skyline Realty" });
    const meridian = await makeTenant({ name: "Meridian Estates" });

    await placeAiCall(meridian.context, meridian.leadId);

    expect(JSON.stringify(placed[0]!.context)).not.toContain("Skyline");
    expect(skyline.orgId).not.toBe(meridian.orgId);
  });

  it("3. a campaign call is branded like a single call", async () => {
    const tenant = await makeTenant({ name: "Orchid Homes" });

    await startCampaign(tenant.context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    expect(placed).toHaveLength(1);
    expect(placed[0]!.context.companyName).toBe("Orchid Homes");
  });

  it("4. the agent name follows the organization", async () => {
    const a = await makeTenant({ name: "A Realty", agentName: "Aarti" });
    const b = await makeTenant({ name: "B Realty", agentName: "Neha" });

    await placeAiCall(a.context, a.leadId);
    await placeAiCall(b.context, b.leadId);

    expect(placed[0]!.context.agentName).toBe("Aarti");
    expect(placed[1]!.context.agentName).toBe("Neha");
  });

  it("5. an organization with no agent name still gets one", async () => {
    // A cosmetic gap must not stop a buyer being rung.
    const tenant = await makeTenant({ name: "Plain Realty", agentName: null });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.context.agentName).toBeTruthy();
  });
});

describe("routing: assistant, number and voice", () => {
  it("6. a dedicated assistant is used when the tenant has one", async () => {
    const tenant = await makeTenant({
      name: "Bespoke Realty",
      assistantId: "assistant-of-their-own",
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.assistantId).toBe("assistant-of-their-own");
  });

  it("7. no dedicated assistant means the shared one", async () => {
    const tenant = await makeTenant({ name: "Shared Realty" });

    await placeAiCall(tenant.context, tenant.leadId);

    // Undefined, so the provider falls back to the deployment default.
    expect(placed[0]!.tenant?.assistantId).toBeUndefined();
  });

  it("8. the tenant's own number is what the buyer sees", async () => {
    const tenant = await makeTenant({
      name: "Numbered Realty",
      phoneNumberId: `phone-${String(Date.now())}`,
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.phoneNumberId).toBeTruthy();
  });

  it("9. two tenants do not share a caller ID", async () => {
    const a = await makeTenant({
      name: "A",
      phoneNumberId: `pa-${String(Date.now())}`,
    });
    const b = await makeTenant({
      name: "B",
      phoneNumberId: `pb-${String(Date.now())}`,
    });

    await placeAiCall(a.context, a.leadId);
    await placeAiCall(b.context, b.leadId);

    expect(placed[0]!.tenant?.phoneNumberId).not.toBe(
      placed[1]!.tenant?.phoneNumberId,
    );
  });

  it("10. the voice follows the organization", async () => {
    const hindi = await makeTenant({
      name: "Hindi Realty",
      voiceId: "hi-IN-AartiNeural",
    });
    const japanese = await makeTenant({
      name: "Tokyo Realty",
      voiceId: "ja-JP-NanamiNeural",
    });

    await placeAiCall(hindi.context, hindi.leadId);
    await placeAiCall(japanese.context, japanese.leadId);

    expect(placed[0]!.tenant?.voiceId).toBe("hi-IN-AartiNeural");
    expect(placed[1]!.tenant?.voiceId).toBe("ja-JP-NanamiNeural");
  });

  it("11. transcriber languages follow the organization", async () => {
    const tenant = await makeTenant({
      name: "Tokyo Realty",
      languages: ["ja"],
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.languages).toEqual(["ja"]);
  });

  it("12. an empty language list leaves the assistant's own config alone", async () => {
    const tenant = await makeTenant({ name: "Default Realty", languages: [] });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.languages).toBeUndefined();
  });
});

describe("money follows the market", () => {
  it("13. an Indian tenant hears lakhs", async () => {
    const tenant = await makeTenant({
      name: "Indore Realty",
      currency: "INR",
      price: 6_500_000n,
    });

    const said = await searchProperties(
      { organizationId: tenant.orgId, leadId: null },
      { location: "Vijay Nagar" },
    );

    expect(said).toContain("₹65 L");
  });

  it("14. a Japanese tenant never hears rupees", async () => {
    const tenant = await makeTenant({
      name: "Tokyo Realty",
      currency: "JPY",
      price: 65_000_000n,
    });

    const said = await searchProperties(
      { organizationId: tenant.orgId, leadId: null },
      { location: "Vijay Nagar" },
    );

    expect(said).not.toContain("₹");
    expect(said).not.toContain(" L,");
    expect(said).toMatch(/[¥￥]|JPY/);
  });

  it("15. two tenants reading the same price say different money", async () => {
    const inr = await makeTenant({
      name: "Rupee Realty",
      currency: "INR",
      price: 1_000_000n,
    });
    const usd = await makeTenant({
      name: "Dollar Realty",
      currency: "USD",
      price: 1_000_000n,
    });

    const said = await Promise.all([
      searchProperties({ organizationId: inr.orgId, leadId: null }, {}),
      searchProperties({ organizationId: usd.orgId, leadId: null }, {}),
    ]);

    expect(said[0]).toContain("₹");
    expect(said[1]).not.toContain("₹");
  });
});

describe("tenant isolation holds under failure", () => {
  it("16. inventory search never crosses tenants", async () => {
    // Both own a "Vijay Nagar" listing; each must only ever hear its own.
    const a = await makeTenant({ name: "A Realty", price: 5_000_000n });
    const b = await makeTenant({ name: "B Realty", price: 9_000_000n });

    const forA = await searchProperties(
      { organizationId: a.orgId, leadId: null },
      { location: "Vijay Nagar" },
    );

    expect(forA).toContain("₹50 L");
    expect(forA).not.toContain("₹90 L");
    expect(b.orgId).not.toBe(a.orgId);
  });

  it("17. an unknown organization names no company at all", async () => {
    // Naming the wrong consultancy to somebody's buyer is worse than vagueness.
    const voice = await tenantVoice("00000000-0000-0000-0000-000000000000");

    expect(voice.companyName).not.toContain("Skyline");
    expect(voice.tenant.assistantId).toBeUndefined();
    expect(voice.currency).toBe("INR");
  });

  it("18. a call cannot be placed into another tenant's lead", async () => {
    const a = await makeTenant({ name: "A Realty" });
    const b = await makeTenant({ name: "B Realty" });

    await expect(placeAiCall(a.context, b.leadId)).rejects.toThrow();
    expect(placed).toHaveLength(0);
  });
});

describe("an admin configures their own voice", () => {
  it("19. what is saved in settings is what the call uses", async () => {
    const tenant = await makeTenant({ name: "Self Serve Realty" });

    await updateVoiceIdentity(tenant.context, {
      voiceAgentName: "Neha",
      voiceProvider: "azure",
      voiceId: "hi-IN-AnanyaNeural",
      voiceLanguages: "hi, en",
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.context.agentName).toBe("Neha");
    expect(placed[0]!.tenant?.voiceId).toBe("hi-IN-AnanyaNeural");
    expect(placed[0]!.tenant?.voiceProvider).toBe("azure");
    expect(placed[0]!.tenant?.languages).toEqual(["hi", "en"]);
  });

  it("20. the voice vendor is never assumed", async () => {
    // An ElevenLabs id sent as Azure does not fall back — it fails the call.
    const tenant = await makeTenant({ name: "Eleven Realty" });

    await updateVoiceIdentity(tenant.context, {
      voiceProvider: "11labs",
      voiceId: "XdxOBLRN2UCpaYs8XVA7",
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.voiceProvider).toBe("11labs");
  });

  it("21. clearing a field returns the call to the shared default", async () => {
    const tenant = await makeTenant({
      name: "Reverting Realty",
      agentName: "Neha",
      voiceId: "hi-IN-AnanyaNeural",
    });

    await updateVoiceIdentity(tenant.context, {
      voiceAgentName: "",
      voiceProvider: "",
      voiceId: "",
      voiceLanguages: "",
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.voiceId).toBeUndefined();
    expect(placed[0]!.tenant?.languages).toBeUndefined();
    // Still names somebody — a cleared field must not silence the greeting.
    expect(placed[0]!.context.agentName).toBeTruthy();
  });

  it("22. two organizations cannot claim the same phone number", async () => {
    // The one field where a mistake routes another consultancy's incoming
    // calls into this one.
    const shared = `shared-${String(Date.now())}`;
    const a = await makeTenant({ name: "A Realty" });
    const b = await makeTenant({ name: "B Realty" });

    await updateVoiceIdentity(a.context, { voicePhoneNumberId: shared });

    await expect(
      updateVoiceIdentity(b.context, { voicePhoneNumberId: shared }),
    ).rejects.toThrow(/already assigned/i);
  });

  it("23. an organization may keep its own number across saves", async () => {
    // The uniqueness check must not mistake a tenant for its own rival.
    const own = `own-${String(Date.now())}`;
    const tenant = await makeTenant({ name: "Keeper Realty" });

    await updateVoiceIdentity(tenant.context, { voicePhoneNumberId: own });
    await updateVoiceIdentity(tenant.context, {
      voicePhoneNumberId: own,
      voiceAgentName: "Renamed",
    });

    await placeAiCall(tenant.context, tenant.leadId);

    expect(placed[0]!.tenant?.phoneNumberId).toBe(own);
    expect(placed[0]!.context.agentName).toBe("Renamed");
  });

  it("24. a settings change never reaches another tenant", async () => {
    const a = await makeTenant({ name: "A Realty", agentName: "Asha" });
    const b = await makeTenant({ name: "B Realty", agentName: "Bina" });

    await updateVoiceIdentity(a.context, { voiceAgentName: "Changed" });

    await placeAiCall(b.context, b.leadId);

    expect(placed[0]!.context.agentName).toBe("Bina");
    expect(placed[0]!.context.companyName).toBe("B Realty");
  });
});
