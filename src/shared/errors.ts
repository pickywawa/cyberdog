// Errors shared by both processes: an error code thrown as is, and the message of whatever was thrown.

/** Throws an Error whose message is a code (an i18n key, or one the caller maps to a text). */
export const fail = (code: string): never => {
  throw new Error(code)
}

/** The message of a thrown value, whether an Error or anything else. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
