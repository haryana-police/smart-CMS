import CmsLoginPage from "./CmsLoginPage";
import LegacyLoginPage from "./LegacyLoginPage";

// Test VM keeps the original login screen; live uses the newer design.
// Set CMS_LEGACY_LOGIN=true in the deployment's .env to serve the legacy page.
export default function LoginPage() {
  return process.env.CMS_LEGACY_LOGIN === "true" ? <LegacyLoginPage /> : <CmsLoginPage />;
}
