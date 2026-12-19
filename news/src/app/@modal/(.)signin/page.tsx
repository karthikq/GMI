import Modal from "@/components/Modal";
import SignInCard from "@/components/SignInCard";
import { phoneAuthEnabled } from "@/lib/phoneAuthConfig";

export default function SignInModal() {
  return (
    <Modal label="Sign in">
      <SignInCard
        phoneLoginEnabled={phoneAuthEnabled("phone-login")}
        phoneRegistrationEnabled={phoneAuthEnabled("phone-registration")}
      />
    </Modal>
  );
}
