import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AuthTransit } from "@/components/auth/transit";
import { RecoveryForm } from "@/components/auth/forms";
import { ContentPage } from "@/components/content-page";
import { recoveryCookie } from "@/lib/auth";
import { RecoveryLink } from "@/components/auth/recovery-link";

export const metadata: Metadata = {
  title: "Password recovery",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function Recovery({
  searchParams,
}: {
  searchParams: Promise<{
    token_hash?: string;
    code?: string;
    reset?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  if (params.token_hash || params.code || params.error)
    return (
      <AuthTransit
        token={params.token_hash}
        code={params.code}
        error={params.error}
        type="recovery"
        recovery
      />
    );
  const reset = params.reset === "1" && (await cookies()).has(recoveryCookie);
  return (
    <RecoveryLink>
      <ContentPage
        label="Account recovery"
        title={reset ? "Choose a new password" : "Reset your password"}
        description={
          reset
            ? "Use a password of at least 12 characters."
            : "Request a secure recovery link using the email linked to your account."
        }
      >
        <RecoveryForm reset={reset} />
      </ContentPage>
    </RecoveryLink>
  );
}
