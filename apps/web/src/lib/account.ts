import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { api } from "./api";

/** A11: make a free passkey account. Saves this device's spots to it. */
export async function createAccount(displayName: string) {
  const opts = await api<any>("POST", "/account/register/options", { display_name: displayName });
  const { account_id, ...optionsJSON } = opts;
  const response = await startRegistration({ optionsJSON });
  return api<{ account_id: string; saved_spots: number }>("POST", "/account/register", { response, account_id, display_name: displayName });
}

export async function signInToAccount() {
  const optionsJSON = await api<any>("POST", "/account/login/options");
  const response = await startAuthentication({ optionsJSON });
  return api<{ account_id: string; saved_spots: number }>("POST", "/account/login", { response });
}

/** Plain message for a passkey prompt the person closed. */
export function passkeyError(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError" || name === "AbortError") return "Passkey cancelled. Try again when you're ready.";
  return (e as Error)?.message ?? "Something went wrong";
}
