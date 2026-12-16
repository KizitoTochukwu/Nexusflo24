/** Only an accepted provider redirect hands control away from the AI conversation. */
export function transferStarted(name: string, output: unknown): boolean {
  const result = output as { ok?: boolean; transfer_started?: boolean } | null;
  return name === "transfer_call" && result?.ok === true && result?.transfer_started === true;
}
