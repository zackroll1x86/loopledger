import { describe, expect, it } from "vitest";
import { analyzeTrace, renderTraceReport, type RateCard } from "./traceAnalyzer";

const RATES: RateCard = {
  inputPerMillion: 2,
  cachedPerMillion: 0.5,
  outputPerMillion: 8,
};

describe("usage aggregation", () => {
  it("sums nested usage and cached input cost", () => {
    const report = analyzeTrace(
      `{"model":"gpt-5-codex","usage":{"input_tokens":100000,` +
        `"input_tokens_details":{"cached_tokens":25000},"output_tokens":10000}}`,
      RATES,
    );

    expect(report.totals).toEqual({
      inputTokens: 100000,
      cachedTokens: 25000,
      outputTokens: 10000,
      cost: 0.2425,
    });
  });

  it("accepts a JSON array of usage events", () => {
    const report = analyzeTrace(
      JSON.stringify([
        { model: "model-a", usage: { prompt_tokens: 1000, completion_tokens: 200 } },
        { model: "model-b", usage: { prompt_tokens: 3000, completion_tokens: 400 } },
      ]),
      RATES,
    );

    expect(report.events).toHaveLength(2);
    expect(report.totals.inputTokens).toBe(4000);
    expect(report.totals.outputTokens).toBe(600);
  });

  it("groups usage by model", () => {
    const report = analyzeTrace(
      `{"model":"model-a","usage":{"input_tokens":1000,"output_tokens":100}}\n` +
        `{"model":"model-b","usage":{"input_tokens":2000,"output_tokens":200}}`,
      RATES,
    );

    expect(report.models).toEqual([
      expect.objectContaining({ model: "model-a", inputTokens: 1000 }),
      expect.objectContaining({ model: "model-b", inputTokens: 2000 }),
    ]);
  });
});

describe("input validation", () => {
  it("keeps valid JSONL records when another line is malformed", () => {
    const report = analyzeTrace(
      `{"model":"model-a","usage":{"input_tokens":1000,"output_tokens":100}}\n` +
        `{"model":"broken"\n` +
        `{"model":"model-b","usage":{"input_tokens":2000,"output_tokens":200}}`,
      RATES,
    );

    expect(report.events).toHaveLength(2);
    expect(report.parseErrors).toEqual([expect.objectContaining({ line: 2 })]);
  });

  it("returns a parse error for empty input", () => {
    const report = analyzeTrace("", RATES);

    expect(report.parseErrors).toEqual([expect.objectContaining({ line: 1 })]);
    expect(report.events).toEqual([]);
  });
});

describe("loop signals", () => {
  it("detects a repeated tool call signature", () => {
    const call = JSON.stringify({
      type: "function_call",
      name: "read_file",
      arguments: { path: "README.md" },
    });
    const report = analyzeTrace(`${call}\n${call}\n${call}`, RATES);

    expect(report.findings).toContainEqual(
      expect.objectContaining({
        id: "loop.repeated-tool-call",
        severity: "warning",
        count: 3,
      }),
    );
  });

  it("detects a large input-token jump", () => {
    const report = analyzeTrace(
      `{"usage":{"input_tokens":1000,"output_tokens":100}}\n` +
        `{"usage":{"input_tokens":20000,"output_tokens":100}}`,
      RATES,
    );

    expect(report.findings).toContainEqual(
      expect.objectContaining({ id: "context.spike", severity: "warning" }),
    );
  });

  it("detects repeated long content without exposing the content", () => {
    const text =
      "This is a long repeated context block that should be compressed before another agent turn.";
    const report = analyzeTrace(
      `${JSON.stringify({ type: "message", text })}\n` +
        `${JSON.stringify({ type: "message", text })}`,
      RATES,
    );

    expect(report.findings).toContainEqual(
      expect.objectContaining({ id: "context.repeated-block", count: 2 }),
    );
    expect(JSON.stringify(report)).not.toContain("long repeated context block");
  });
});

describe("report rendering", () => {
  it("omits raw prompt content from the markdown report", () => {
    const report = analyzeTrace(
      `{"model":"model-a","text":"private prompt content",` +
        `"usage":{"input_tokens":1000,"output_tokens":100}}`,
      RATES,
    );
    const markdown = renderTraceReport(report, "session.jsonl");

    expect(markdown).toContain("# LoopLedger Report");
    expect(markdown).not.toContain("private prompt content");
    expect(markdown).toContain("model-a");
  });
});
