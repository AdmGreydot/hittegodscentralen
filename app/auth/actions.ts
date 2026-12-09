"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { api, clearSession, setSession, type Session } from "../../lib/api";
import {
  validatePassword,
  validateSignup,
  EMAIL_RE,
  type AuthErrors,
  type AuthResult,
} from "./validation";

// Logging in, signing up and passwords go through the backend (/auth/...), which also sends the
// mails. The session is kept in cookies (lib/api.ts).

function text(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

// Passwords are taken as typed: spaces can be part of them.
function raw(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

const UNAVAILABLE = "Du kunne ikke logges ind lige nu. Prøv igen om lidt.";

export async function logIn(form: FormData): Promise<AuthResult> {
  const email = text(form, "email").toLowerCase();
  const password = raw(form, "password");
  if (!email || !password) return { message: "Udfyld e-mail og adgangskode." };

  const result = await api<Session>("/auth/login", { method: "POST", body: { email, password }, auth: false });
  if (!result.ok) return { message: result.data.message ?? UNAVAILABLE };

  await setSession(result.data);
  refresh();
  return { ok: true };
}

export async function signUp(form: FormData): Promise<AuthResult> {
  const input = {
    fullName: text(form, "fullName"),
    email: text(form, "email").toLowerCase(),
    emailRepeat: text(form, "emailRepeat").toLowerCase(),
    password: raw(form, "password"),
    passwordRepeat: raw(form, "passwordRepeat"),
    terms: form.get("terms") === "on",
  };
  const errors = validateSignup(input);
  if (Object.keys(errors).length) return { errors };

  // The backend creates the unconfirmed user and sends the confirmation mail. The welcome mail
  // follows once the e-mail is confirmed (app/auth/confirm).
  const result = await api("/auth/signup", {
    method: "POST",
    body: { fullName: input.fullName, email: input.email, password: input.password },
    auth: false,
  });
  if (!result.ok) {
    if (result.data.errors) return { errors: result.data.errors as AuthErrors };
    return { message: result.data.message ?? "Kontoen kunne ikke oprettes lige nu. Prøv igen om lidt." };
  }
  return { ok: true, checkEmail: true };
}

export async function requestPasswordReset(form: FormData): Promise<AuthResult> {
  const email = text(form, "email").toLowerCase();
  if (!EMAIL_RE.test(email)) return { errors: { email: "Skriv en gyldig e-mailadresse." } };

  // The backend answers the same whether or not the e-mail has an account.
  const result = await api("/auth/password-reset", { method: "POST", body: { email }, auth: false });
  if (!result.ok && result.status === 429) return { message: result.data.message };
  if (!result.ok && result.data.errors) return { errors: result.data.errors as AuthErrors };
  return { ok: true, checkEmail: true };
}

export async function updatePassword(form: FormData): Promise<AuthResult> {
  const password = raw(form, "password");
  const errors: AuthErrors = {};
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  else if (password !== raw(form, "passwordRepeat")) {
    errors.passwordRepeat = "Adgangskoderne er ikke ens.";
  }
  if (Object.keys(errors).length) return { errors };

  // The reset link logged the user in (app/auth/confirm). The backend mails them about the change.
  const result = await api("/auth/password", { method: "PUT", body: { password } });
  if (!result.ok) {
    if (result.status === 401) {
      return { message: "Linket er udløbet. Bed om et nyt link til at nulstille din adgangskode." };
    }
    if (result.data.errors) return { errors: result.data.errors as AuthErrors };
    return { message: result.data.message ?? "Adgangskoden kunne ikke gemmes. Prøv igen om lidt." };
  }

  redirect("/profil");
}

// Deletes the logged-in user's account. The backend removes their data and mails them and the
// people they wrote with.
export async function deleteAccount(): Promise<{ error?: string }> {
  const result = await api("/me", { method: "DELETE" });
  if (!result.ok) {
    if (result.status === 401) return { error: "Du er blevet logget ud. Log ind igen for at slette din konto." };
    return { error: result.data.message ?? "Kontoen kunne ikke slettes. Prøv igen om lidt, eller skriv til os." };
  }

  // The user no longer exists; just clear the session cookies in this browser.
  await clearSession();
  redirect("/konto-slettet");
}

export async function logOut() {
  await api("/auth/logout", { method: "POST" });
  await clearSession();
  redirect("/");
}
