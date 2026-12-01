import { supabase, supabaseReady } from "@/lib/supabase";
import { ApiError } from "@/lib/api";

function guard(): void {
  if (!supabaseReady) {
    throw new ApiError("Supabase is not configured. Add VITE_SUPABASE_URL and the publishable key.", {
      code: "NOT_CONFIGURED",
    });
  }
}

export async function signUp(email: string, password: string, fullName: string): Promise<{ needsVerification: boolean }> {
  guard();
  const cleanEmail = email.trim();
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo: `${window.location.origin}/dashboard`,
    },
  });
  if (error) throw new ApiError(error.message, { code: "SIGNUP_FAILED" });
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new ApiError("An account with this email already exists. Sign in or reset your password.", {
      code: "EMAIL_EXISTS",
    });
  }
  return { needsVerification: !data.session };
}

export async function signIn(email: string, password: string): Promise<void> {
  guard();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new ApiError(error.message, { code: "SIGNIN_FAILED" });
}

export async function resendVerification(email: string): Promise<void> {
  guard();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.trim(),
    options: { emailRedirectTo: `${window.location.origin}/dashboard` },
  });
  if (error) throw new ApiError(error.message, { code: "RESEND_FAILED" });
}

export async function signInWithGoogle(): Promise<void> {
  guard();
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${window.location.origin}/dashboard` },
  });
  if (error) throw new ApiError(error.message, { code: "OAUTH_FAILED" });
}

export async function requestPasswordReset(email: string): Promise<void> {
  guard();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  if (error) throw new ApiError(error.message, { code: "RESET_FAILED" });
}

export async function updatePassword(password: string): Promise<void> {
  guard();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw new ApiError(error.message, { code: "UPDATE_FAILED" });
}

export async function signOut(): Promise<void> {
  if (!supabaseReady) return;
  await supabase.auth.signOut();
}
