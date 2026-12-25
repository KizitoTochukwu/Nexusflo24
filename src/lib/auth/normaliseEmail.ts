/** Sign-in emails ignore surrounding spaces and letter case (phone keyboards and autofill add both). */
export function normaliseEmail(input: string): string {
  return input.trim().toLowerCase();
}
