/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly GATEPASS_VERIFY_URL?: string;
  readonly GATEPASS_TIER_URL?: string;
  readonly GATEPASS_SIGNUP_URL?: string;
  readonly GATEPASS_WAITLIST_BANNER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
