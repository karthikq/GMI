import { Suspense } from "react";
import Modal from "@/components/Modal";
import SignInCard from "@/components/SignInCard";
import { phoneAuthEnabled } from "@/lib/phoneAuthConfig";

async function SignInModalContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; callbackUrl?: string }>;
}) {
  const { next, callbackUrl } = await searchParams;
  return (
    <Modal label="Sign in">
      <SignInCard
        phoneLoginEnabled={phoneAuthEnabled("phone-login")}
        phoneRegistrationEnabled={phoneAuthEnabled("phone-registration")}
        initialReturnTo={next ?? callbackUrl}
      />
    </Modal>
  );
}

export default function SignInModal(props: {
  searchParams: Promise<{ next?: string; callbackUrl?: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <SignInModalContent {...props} />
    </Suspense>
  );
}
