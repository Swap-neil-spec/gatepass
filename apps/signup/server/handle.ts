import { decideWaitlist } from "./decide.js";
import { remember } from "./store.js";

export async function handleWaitlist(input: {
  method: string | undefined;
  ip: string;
  body: unknown;
  env: NodeJS.ProcessEnv;
  file: string;
  now?: number;
  hits?: Map<string, number[]>;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  return decideWaitlist({
    method: input.method,
    ip: input.ip,
    body: input.body,
    env: input.env,
    now: input.now,
    hits: input.hits,
    save: (fields) =>
      remember({
        email: fields.email,
        role: fields.role,
        company: fields.company,
        useCase: fields.useCase,
        product: fields.product,
        agentStack: fields.agentStack,
        actionsPerDay: fields.actionsPerDay,
        at: fields.at,
        file: input.file,
        env: input.env,
      }),
  });
}
