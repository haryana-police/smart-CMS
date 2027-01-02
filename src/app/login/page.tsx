import LegacyLoginPage from "./LegacyLoginPage";

// Always render the approved full-width white login layout; officer 1-Click picker
// and password-login restrictions remain strictly controlled by /api/auth/session.
export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LegacyLoginPage />;
}
