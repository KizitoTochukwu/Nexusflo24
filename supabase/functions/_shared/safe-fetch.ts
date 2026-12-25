// Fetches a public web page without letting the request reach private or
// internal addresses, including through redirects.
function ipv4IsPrivate(ip: string): boolean {
  const p = ip.split(".").map((n) => Number(n));
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
    (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

function ipv6IsPrivate(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v === "::" || v === "::1") return true;
  const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return ipv4IsPrivate(mapped[1]!);
  return v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") ||
    v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff") || v.startsWith("::ffff:") ||
    v.startsWith("64:ff9b") || v.startsWith("2001:db8");
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("invalid_url"); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("invalid_scheme");
  if (url.username || url.password) throw new Error("credentials_not_allowed");
  if (url.port && !["80", "443"].includes(url.port)) throw new Error("port_not_allowed");
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".lan") || !host.includes(".") && !host.includes(":")) {
    throw new Error("private_host");
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    if (ipv4IsPrivate(host)) throw new Error("private_address");
    return url;
  }
  if (host.includes(":")) {
    if (ipv6IsPrivate(host)) throw new Error("private_address");
    return url;
  }
  if (/^[0-9.x]+$/i.test(host)) throw new Error("private_address"); // numeric/hex host tricks
  const addresses: string[] = [];
  for (const type of ["A", "AAAA"] as const) {
    try { addresses.push(...(await Deno.resolveDns(host, type))); } catch (_e) { /* no record of this type */ }
  }
  if (addresses.length === 0) throw new Error("unresolvable_host");
  for (const ip of addresses) {
    if (ip.includes(":") ? ipv6IsPrivate(ip) : ipv4IsPrivate(ip)) throw new Error("private_address");
  }
  return url;
}

/** GET a public page as text. Follows at most 3 redirects, re-checking each hop. */
export async function fetchPublicText(
  raw: string,
  opts: { headers?: Record<string, string>; maxBytes?: number; timeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; text: string }> {
  const maxBytes = opts.maxBytes ?? 1_500_000;
  let current = raw;
  for (let hop = 0; hop <= 3; hop++) {
    const url = await assertPublicUrl(current);
    const res = await fetch(url, {
      headers: opts.headers ?? {},
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      await res.body?.cancel();
      if (!next) return { ok: false, status: res.status, text: "" };
      current = new URL(next, url).toString();
      continue;
    }
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      return { ok: false, status: res.status, text: "" };
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    await reader.cancel().catch(() => {});
    const merged = new Uint8Array(Math.min(total, maxBytes));
    let offset = 0;
    for (const c of chunks) {
      const slice = c.subarray(0, Math.min(c.byteLength, merged.byteLength - offset));
      merged.set(slice, offset);
      offset += slice.byteLength;
      if (offset >= merged.byteLength) break;
    }
    return { ok: true, status: res.status, text: new TextDecoder().decode(merged) };
  }
  throw new Error("too_many_redirects");
}
