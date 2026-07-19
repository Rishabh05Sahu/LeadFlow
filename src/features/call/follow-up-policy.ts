import { CallOutcome, TaskPriority } from "@prisma/client";

/**
 * What should happen after a call with each outcome.
 *
 * This is the product's central claim expressed as data: no lead is left
 * without a next step. Keeping it as a table rather than branching inside the
 * service means the policy can be read, tested and argued about in one place —
 * and later made configurable per organization without touching call logging.
 */
export interface FollowUpPolicy {
  /** Whether a follow-up is proposed by default. */
  followUpByDefault: boolean;
  /** How long after the call the follow-up is due. */
  followUpAfterHours: number;
  priority: TaskPriority;
  /** Task title, phrased as the instruction the agent will read later. */
  taskTitle: string;
  /** True when the outcome means this number should not be dialled again. */
  stopCalling: boolean;
}

const POLICIES: Record<CallOutcome, FollowUpPolicy> = {
  // Spoke to them: the next step depends on the conversation, so a follow-up
  // is offered but not assumed.
  [CallOutcome.CONNECTED]: {
    followUpByDefault: false,
    followUpAfterHours: 48,
    priority: TaskPriority.MEDIUM,
    taskTitle: "Follow up after the call",
    stopCalling: false,
  },

  // Nobody picked up. This is the case the whole product exists for — one
  // missed call must never be where a lead quietly ends.
  [CallOutcome.NO_ANSWER]: {
    followUpByDefault: true,
    followUpAfterHours: 4,
    priority: TaskPriority.HIGH,
    taskTitle: "Try calling again — no answer last time",
    stopCalling: false,
  },

  [CallOutcome.BUSY]: {
    followUpByDefault: true,
    followUpAfterHours: 2,
    priority: TaskPriority.HIGH,
    taskTitle: "Call back — line was busy",
    stopCalling: false,
  },

  [CallOutcome.VOICEMAIL]: {
    followUpByDefault: true,
    followUpAfterHours: 24,
    priority: TaskPriority.MEDIUM,
    taskTitle: "Call back — left a voicemail",
    stopCalling: false,
  },

  // A buyer who asked to be called later has given the strongest possible
  // signal about timing, so the follow-up is mandatory and uses their time.
  [CallOutcome.CALL_BACK_LATER]: {
    followUpByDefault: true,
    followUpAfterHours: 24,
    priority: TaskPriority.HIGH,
    taskTitle: "Call back as promised",
    stopCalling: false,
  },

  // Chasing a wrong number wastes the agent and annoys a stranger.
  [CallOutcome.WRONG_NUMBER]: {
    followUpByDefault: false,
    followUpAfterHours: 0,
    priority: TaskPriority.LOW,
    taskTitle: "Find a correct number for this lead",
    stopCalling: true,
  },

  // Respect a no. The lead can still be closed as lost deliberately, but the
  // product will not queue another call.
  [CallOutcome.NOT_INTERESTED]: {
    followUpByDefault: false,
    followUpAfterHours: 0,
    priority: TaskPriority.LOW,
    taskTitle: "Confirm the lead is closed",
    stopCalling: true,
  },
};

export function followUpPolicyFor(outcome: CallOutcome): FollowUpPolicy {
  return POLICIES[outcome];
}

/**
 * When the follow-up should fall due.
 *
 * A promised callback time always wins over the policy default: the buyer said
 * when, and overriding that with "in 24 hours" is how a consultancy loses
 * trust.
 */
export function followUpDueAt(
  outcome: CallOutcome,
  calledAt: Date,
  promisedCallBackAt?: Date,
): Date | null {
  if (promisedCallBackAt !== undefined) {
    return promisedCallBackAt;
  }

  const policy = followUpPolicyFor(outcome);

  if (policy.followUpAfterHours === 0) {
    return null;
  }

  return new Date(
    calledAt.getTime() + policy.followUpAfterHours * 60 * 60 * 1000,
  );
}

/** Outcomes that mean an agent actually spoke to the buyer. */
export function didConnect(outcome: CallOutcome): boolean {
  return (
    outcome === CallOutcome.CONNECTED ||
    outcome === CallOutcome.CALL_BACK_LATER ||
    outcome === CallOutcome.NOT_INTERESTED
  );
}
