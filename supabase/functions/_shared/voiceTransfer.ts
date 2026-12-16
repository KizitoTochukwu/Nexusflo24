/** Redirect only this account's existing, active call; never initiate a new call. */
export async function redirectVoiceCall(
  call: { provider: string; provider_call_id: string; status: string },
  number: string,
  credentials: { account_sid?: string; auth_token?: string },
  request: typeof fetch = fetch,
): Promise<void> {
  if (call.provider !== "twilio" || !/^CA[0-9a-f]{32}$/i.test(call.provider_call_id || "") ||
      !["ringing", "in_progress"].includes(call.status) || !/^\+[1-9]\d{6,14}$/.test(number)) {
    throw new Error("This call cannot be transferred");
  }
  const sid = credentials.account_sid || "";
  const token = credentials.auth_token || "";
  if (!/^AC[0-9a-f]{32}$/i.test(sid) || !token) throw new Error("Telephone credentials unavailable");
  const response = await request(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls/${call.provider_call_id}.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${sid}:${token}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ Twiml: `<Response><Say voice="Polly.Amy">Let me put you through now — one moment.</Say><Dial>${number}</Dial></Response>` }),
  });
  // Do not log provider bodies: they can include telephone numbers and account details.
  if (!response.ok) throw new Error(`Telephone transfer rejected (${response.status})`);
  const data = await response.json();
  if (data?.sid !== call.provider_call_id || data?.status !== "in-progress") {
    throw new Error("Telephone transfer was not accepted for this call");
  }
}
