import type { Session } from "./engine";
export const apiURL = (process.env.NEXT_PUBLIC_API_URL || "").replace(
  /\/$/,
  "",
);
export async function request(path: string, body?: unknown) {
  const res = await fetch(apiURL + path, {
    ...(body !== undefined
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!res.ok) {
    let message = "Ошибка API: " + res.status;
    try {
      const data = await res.json();
      message = typeof data.detail === "string" ? data.detail : message;
    } catch {}
    throw new Error(message);
  }
  return res.json();
}
export function fromServer(data: Partial<Session>): Session {
  return {
    ...data,
    server: true,
    transactions: [...(data.transactions || [])].sort(
      (a, b) => a.time - b.time,
    ),
    audit: data.audit || [],
  } as Session;
}
