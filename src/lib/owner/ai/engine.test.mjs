import { register } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.MONGODB_URI ||= "mongodb://unused"; // models are loaded, never queried
register("../../../../scripts/entity/alias-hooks.mjs", import.meta.url);
const { runAssistant, LIMIT_REACHED } = await import("./engine.js");

const reply = (output, usage = { input_tokens: 100, output_tokens: 20 }) => ({ ok: true, json: async () => ({ output, usage }) });
const ctx = { entity: "ALL", actor: { name: "t" } };
const deps = (fetch, extra) => ({ fetch, apiKey: "k", model: "m", now: () => new Date("2026-12-16T06:00:00Z"), ...extra });

test("two tool rounds, then an answer", async () => {
  const bodies = [];
  const answers = [
    reply([{ type: "reasoning", id: "rs_1", encrypted_content: "enc" }, { type: "function_call", id: "fc_1", call_id: "c1", name: "resolve_dates", arguments: "{\"phrase\":\"pichle mahine\"}" }]),
    reply([{ type: "function_call", id: "fc_2", call_id: "c2", name: "describe_data", arguments: "{\"collection\":\"leads\"}" }, { type: "function_call", id: "fc_3", call_id: "c3", name: "describe_data", arguments: "{\"collection\":\"users\"}" }]),
    reply([{ type: "message", role: "assistant", content: [{ type: "output_text", text: "Nov: ₹1" }] }]),
  ];
  const fetch = async (url, init) => { bodies.push(JSON.parse(init.body)); return answers.shift(); };
  const out = await runAssistant({ question: "q", history: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }], ctx, deps: deps(fetch) });

  assert.equal(out.answer, "Nov: ₹1");
  assert.equal(out.rounds, 3);
  assert.deepEqual(out.usage, { input: 300, output: 60 });
  assert.deepEqual(out.trace.map((t) => t.name), ["resolve_dates", "describe_data", "describe_data"]);
  assert.equal(out.trace[2].error, null); // an unknown collection is an answer to the model, not a failure
  const first = bodies[0];
  assert.equal(first.store, false);
  assert.deepEqual(first.include, ["reasoning.encrypted_content"]);
  assert.equal(first.input.length, 3); // history + question
  const second = bodies[1].input;
  assert.equal(second[3].type, "reasoning"); // passed back before the outputs
  assert.deepEqual(second.at(-1).call_id, "c1");
  assert.equal(JSON.parse(second.at(-1).output).from, "2026-11-01");
  const third = bodies[2].input.filter((i) => i.type === "function_call_output");
  assert.deepEqual(third.map((i) => i.call_id), ["c1", "c2", "c3"]);
  assert.match(third[2].output, /Unknown collection/);
});

test("daily budget reached: OpenAI is not called", async () => {
  let called = false;
  const out = await runAssistant({ question: "q", ctx, deps: deps(async () => { called = true; }, { usedToday: async () => 5_000, limit: 5_000 }) });
  assert.equal(out.answer, LIMIT_REACHED);
  assert.equal(called, false);
});

test("out of rounds: a last answer without tools", async () => {
  const bodies = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    bodies.push(body);
    return body.tool_choice === "none"
      ? reply([{ type: "message", content: [{ type: "output_text", text: "Too broad" }] }])
      : reply([{ type: "function_call", call_id: `c${bodies.length}`, name: "resolve_dates", arguments: "{\"phrase\":\"aaj\"}" }]);
  };
  const out = await runAssistant({ question: "q", ctx, deps: deps(fetch) });
  assert.equal(out.answer, "Too broad");
  assert.equal(out.tooBroad, true);
  assert.equal(bodies.length, 9);
});

test("OpenAI error is raised", async () => {
  const fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: "bad key" } }) });
  await assert.rejects(runAssistant({ question: "q", ctx, deps: deps(fetch) }), /OpenAI 401: bad key/);
});
