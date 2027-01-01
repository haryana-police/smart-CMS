import CmsLoginPage from "./CmsLoginPage";
import LegacyLoginPage from "./LegacyLoginPage";

// The design switch is read per request: the Docker build excludes .env, so a
// build-time flag would be frozen into the prerendered page.
export const dynamic = "force-dynamic";

// Test VM keeps the original login screen; live uses the newer design.
// Set CMS_LEGACY_LOGIN=true in the deployment's .env to serve the legacy page.
export default function LoginPage() {
  return process.env.CMS_LEGACY_LOGIN === "true" ? <LegacyLoginPage /> : <CmsLoginPage />;
}
