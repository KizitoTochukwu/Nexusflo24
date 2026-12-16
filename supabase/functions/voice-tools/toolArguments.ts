/** Accept the canonical args contract and older gateways using input; reject non-objects. */
export function toolArguments(body: { args?: unknown; input?: unknown }): Record<string, unknown> {
  const value = body.args ?? body.input ?? {};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Tool arguments must be an object");
  return value as Record<string, unknown>;
}
