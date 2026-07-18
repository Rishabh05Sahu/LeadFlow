import { ZodError } from "zod";

import type { AppErrorCode, FieldErrors } from "@/lib/errors";
import { GENERIC_ERROR_MESSAGE, isAppError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";

const log = createLogger("action");

/**
 * The uniform result every server action returns.
 *
 * Actions resolve rather than throw, so the client always receives a typed,
 * discriminated value it can narrow on — and a stack trace can never reach the
 * browser as an unhandled rejection.
 */
export type ActionResult<TData> =
  | { success: true; data: TData }
  | {
      success: false;
      error: string;
      code: AppErrorCode;
      fieldErrors?: FieldErrors;
    };

export function ok<TData>(data: TData): ActionResult<TData> {
  return { success: true, data };
}

export function fail<TData = never>(
  error: string,
  code: AppErrorCode = "INTERNAL",
  fieldErrors?: FieldErrors,
): ActionResult<TData> {
  return fieldErrors === undefined
    ? { success: false, error, code }
    : { success: false, error, code, fieldErrors };
}

/**
 * Runs `operation`, converting any thrown error into a safe {@link ActionResult}.
 *
 * Known application errors keep their message and status; a Zod failure becomes
 * field-level validation errors; anything unexpected is logged in full and
 * replaced with a generic message, so internal detail never reaches the client.
 *
 * @param name - Action name, used to attribute log lines.
 * @param operation - The work to run.
 */
export async function withErrorHandling<TData>(
  name: string,
  operation: () => Promise<TData>,
): Promise<ActionResult<TData>> {
  try {
    return ok(await operation());
  } catch (error) {
    if (error instanceof ZodError) {
      return fail(
        "Please correct the highlighted fields.",
        "VALIDATION",
        error.flatten().fieldErrors as FieldErrors,
      );
    }

    if (isAppError(error)) {
      if (!error.isPublic) {
        log.error({ err: error, action: name }, "action failed");
        return fail(GENERIC_ERROR_MESSAGE, error.code);
      }

      log.info(
        { action: name, code: error.code, message: error.message },
        "action rejected",
      );

      const fieldErrors =
        "fieldErrors" in error
          ? (error.fieldErrors as FieldErrors)
          : undefined;

      return fail(error.message, error.code, fieldErrors);
    }

    log.error({ err: error, action: name }, "unhandled action error");
    return fail(GENERIC_ERROR_MESSAGE, "INTERNAL");
  }
}
