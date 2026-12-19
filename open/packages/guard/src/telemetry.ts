import { trace, metrics, SpanStatusCode } from "@opentelemetry/api";

const tracer = trace.getTracer("gatepass");
const meter = metrics.getMeter("gatepass");
const decisions = meter.createCounter("gatepass.decisions");
const refusals = meter.createCounter("gatepass.refusals");
const replayRefusals = meter.createCounter("gatepass.replay_refusals");
const verifyDuration = meter.createHistogram("gatepass.verify.duration");
const killState = meter.createGauge("gatepass.kill_switch.state");

export async function withSpan<T>(name: string, attrs: Record<string, string>, fn: () => Promise<T> | T): Promise<T> {
  return tracer.startActiveSpan(name, async (span) => {
    for (const [key, value] of Object.entries(attrs)) span.setAttribute(key, value);
    try {
      const result = await fn();
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

export function recordDecision(decision: string, reason: string, replay: boolean): void {
  decisions.add(1, { decision });
  if (decision !== "allow") refusals.add(1, { reason });
  if (replay) replayRefusals.add(1);
}

export function recordVerifyMs(ms: number): void {
  verifyDuration.record(ms);
}

export function recordKill(state: string): void {
  killState.record(state === "halted" ? 1 : 0);
}
