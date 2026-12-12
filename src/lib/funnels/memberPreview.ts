/**
 * A member preview may only be attempted for an explicitly requested preview
 * with a signed-in user. Workspace membership is enforced separately by the
 * funnels and funnel_steps row-level security policies.
 */
export function shouldAttemptMemberPreview(
  previewRequested: boolean,
  isAuthenticated: boolean,
): boolean {
  return previewRequested && isAuthenticated;
}
