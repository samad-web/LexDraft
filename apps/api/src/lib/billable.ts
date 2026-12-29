/**
 * Marks an AI result that must not be charged: the model answered, but the
 * answer was empty or unreadable, and the service returns a stand-in ("could
 * not be read, try again") instead of throwing. creditService.withCredits gives
 * the credits back for a marked result.
 *
 * A WeakSet, so the result's JSON (what the client gets) is unchanged. Mark the
 * very object `fn` returns to withCredits: a copy (`{ ...result }`) is unmarked.
 */
const marked = new WeakSet<object>();

export function notBillable<T extends object>(result: T): T {
  marked.add(result);
  return result;
}

export function isNotBillable(result: unknown): boolean {
  return typeof result === 'object' && result !== null && marked.has(result);
}
