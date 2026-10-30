export interface ConfirmResult {
  channel: "in_app";
  sent: false;
  reason: "mail_provider_unconfigured";
}

/**
 * Stub for a later confirmation email. No mail provider is configured.
 * Do not add API keys here. The signup page shows an in-app confirmation.
 */
export function queueWaitlistConfirm(input: { email: string; product: string }): ConfirmResult {
  void input.email;
  void input.product;
  return { channel: "in_app", sent: false, reason: "mail_provider_unconfigured" };
}
