import type { StateStore } from "@gatepass/store";

export interface BreakerOptions {
  refusalLimit?: number;
  verifyFailureLimit?: number;
  windowMs?: number;
  now?: () => number;
}

/**
 * Automatic trips share the same durable kill switch as `gatepass halt`.
 * A trip refuses later calls until an authorized reset.
 */
export class CircuitBreaker {
  private readonly refusals: number[] = [];
  private readonly verifyFailures: number[] = [];
  private readonly refusalLimit: number;
  private readonly verifyFailureLimit: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(
    private readonly store: StateStore,
    options: BreakerOptions = {},
  ) {
    this.refusalLimit = options.refusalLimit ?? 8;
    this.verifyFailureLimit = options.verifyFailureLimit ?? 5;
    this.windowMs = options.windowMs ?? 60_000;
    this.now = options.now ?? Date.now;
  }

  async noteRefusal(): Promise<void> {
    if (this.push(this.refusals) >= this.refusalLimit) await this.trip("refusal_spike");
  }

  async noteVerifyFailure(): Promise<void> {
    if (this.push(this.verifyFailures) >= this.verifyFailureLimit) await this.trip("verify_failure_spike");
  }

  async noteWriteFailure(reason: string): Promise<void> {
    await this.trip(reason);
  }

  private push(bucket: number[]): number {
    const at = this.now();
    bucket.push(at);
    while (bucket.length > 0 && at - bucket[0]! > this.windowMs) bucket.shift();
    return bucket.length;
  }

  private async trip(reason: string): Promise<void> {
    if ((await this.store.getKillSwitch("global")) === "halted") return;
    await this.store.setKillSwitch("global", "halted", "circuit-breaker", reason);
  }
}
