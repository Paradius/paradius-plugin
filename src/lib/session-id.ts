export const SESSION_ID_MAX_LEN = 64;
export const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export function isValidSessionId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  if (id.length === 0 || id.length > SESSION_ID_MAX_LEN) return false;
  return SESSION_ID_RE.test(id);
}

export class InvalidSessionIdError extends Error {
  override readonly name = "InvalidSessionIdError";
  readonly code = "INVALID_SESSION_ID" as const;
  constructor(public readonly raw: unknown) {
    super(`INVALID_SESSION_ID: ${JSON.stringify(raw)}`);
  }
}

export function assertSessionId(id: unknown): asserts id is string {
  if (!isValidSessionId(id)) throw new InvalidSessionIdError(id);
}
