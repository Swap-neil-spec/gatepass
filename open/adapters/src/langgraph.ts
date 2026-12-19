import { Annotation, Command, END, MemorySaver, START, StateGraph, interrupt } from "@langchain/langgraph";
import { ExactGate } from "./gate.js";

const State = Annotation.Root({
  tool: Annotation<string>,
  args: Annotation<Record<string, unknown>>,
  result: Annotation<string>,
});

export function gatedGraph(gate: ExactGate) {
  const graph = new StateGraph(State)
    .addNode("gate", (state) => {
      const resume = interrupt({ tool: state.tool, args: state.args, reason: "receipt_required" }) as { receipt?: unknown } | undefined;
      const decision = gate.run(state.tool, state.args, resume?.receipt);
      if (!decision.ok) return { result: `blocked:${decision.reason}` };
      return { result: decision.output ?? "sent" };
    })
    .addEdge(START, "gate")
    .addEdge("gate", END);
  return graph.compile({ checkpointer: new MemorySaver() });
}

export async function runLangGraph(gate: ExactGate, args: Record<string, unknown>, receipt?: unknown) {
  const app = gatedGraph(gate);
  const config = { configurable: { thread_id: `thread-${gate.calls}-${receipt ? "resume" : "hold"}` } };
  const paused = await app.invoke({ tool: "send_wire", args, result: "" }, config);
  if (!receipt) return { paused, forwarded: gate.calls };
  const resumed = await app.invoke(new Command({ resume: { receipt } }), config);
  return { paused, resumed, forwarded: gate.calls };
}

const gate = new ExactGate();
const args = { amount: "250.00", currency: "USD" };
const held = await runLangGraph(gate, args);
const receipt = gate.issue("send_wire", args, "rec-langgraph-1");
const done = await runLangGraph(gate, args, receipt);
process.stdout.write(`${JSON.stringify({ adapter: "langgraph", sdk: "1.8.1", held: held.forwarded, done })}\n`);
