export interface Invitation { name: string; email: string; country: string; message: string; consent: boolean }
export type Errors = Partial<Record<keyof Invitation, string>>;

/** Same rules as server/invitation.mjs. The browser check is comfort, the server check is the guard. */
export function validate(v: Invitation): Errors {
  const e: Errors = {};
  const name = v.name.trim(), email = v.email.trim();
  if (name.length < 2) e.name = 'Please enter your full name.';
  else if (name.length > 80) e.name = 'Please use at most 80 characters.';
  if (!/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) e.email = 'Please enter a valid email address.';
  if (v.country.trim().length < 2) e.country = 'Please tell us where you are.';
  if (v.message.length > 600) e.message = 'Please use at most 600 characters.';
  if (!v.consent) e.consent = 'We need your consent to reply.';
  return e;
}
export const ENDPOINT = (import.meta.env.VITE_INVITATION_ENDPOINT ?? '').trim();
export const DEMO = !ENDPOINT;

export async function submit(v: Invitation & { finish: string; wheel: string; website: string }) {
  if (DEMO) return; // nothing leaves the browser
  const r = await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v), signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`status ${r.status}`);
}
