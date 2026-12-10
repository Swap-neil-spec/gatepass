/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly GATEPASS_SIGNUP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
