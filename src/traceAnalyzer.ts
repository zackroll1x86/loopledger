export type Severity = "error" | "warning" | "info";

export interface RateCard {
  inputPerMillion: number;
  cachedPerMillion: number;
  outputPerMillion: number;
}

export interface UsageEvent {
  index: number;
  model: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  cost: number;
}

export interface ModelSummary {
  model: string;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  cost: number;
}

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  suggestion: string;
  count?: number;
  eventIndex?: number;
}

export interface ParseIssue {
  line: number;
  message: string;
}

export interface TraceReport {
  events: UsageEvent[];
  totals: {
    inputTokens: number;
    cachedTokens: number;
    outputTokens: number;
    cost: number;
  };
  models: ModelSummary[];
  contextSeries: number[];
  findings: Finding[];
  parseErrors: ParseIssue[];
  rates: RateCard;
}

interface ToolSignal {
  name: string;
  count: number;
}

interface Collector {
  events: UsageEvent[];
  textCounts: Map<string, number>;
  toolCounts: Map<string, ToolSignal>;
}

const TEXT_KEYS = new Set(["text", "output_text", "content", "input_text"]);
const USAGE_KEYS = [
  "input_tokens",
  "prompt_tokens",
  "inputTokens",
  "promptTokens",
  "output_tokens",
  "completion_tokens",
  "outputTokens",
  "completionTokens",
  "total_tokens",
  "totalTokens",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Math.max(0, Number(value));
  }
  return undefined;
}

function firstNumber(
  value: Record<string, unknown>,
  keys: string[],
): number | undefined {
  for (const key of keys) {
    const number = numberValue(value[key]);
    if (number !== undefined) return number;
  }
  return undefined;
}

function nestedNumber(
  value: Record<string, unknown>,
  fields: string[],
  keys: string[],
): number | undefined {
  for (const field of fields) {
    const nested = value[field];
    if (!isRecord(nested)) continue;
    const number = firstNumber(nested, keys);
    if (number !== undefined) return number;
  }
  return undefined;
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function normalizedText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function calculateCost(
  inputTokens: number,
  cachedTokens: number,
  outputTokens: number,
  rates: RateCard,
): number {
  const uncached = Math.max(0, inputTokens - cachedTokens);
  const cost =
    (uncached * rates.inputPerMillion +
      cachedTokens * rates.cachedPerMillion +
      outputTokens * rates.outputPerMillion) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

function usageFrom(value: Record<string, unknown>): Record<string, unknown> | undefined {
  if (isRecord(value.usage)) return value.usage;
  if (USAGE_KEYS.some((key) => value[key] !== undefined)) return value;
  return undefined;
}

function addUsageEvent(
  value: Record<string, unknown>,
  model: string,
  collector: Collector,
  rates: RateCard,
): void {
  const usage = usageFrom(value);
  if (!usage) return;
  const inputTokens =
    firstNumber(usage, ["input_tokens", "prompt_tokens", "inputTokens", "promptTokens"]) ??
    0;
  const outputTokens =
    firstNumber(usage, [
      "output_tokens",
      "completion_tokens",
      "outputTokens",
      "completionTokens",
    ]) ?? 0;
  const nestedCached = nestedNumber(
    usage,
    ["input_tokens_details", "prompt_tokens_details"],
    ["cached_tokens", "cachedTokens"],
  );
  const cachedTokens = Math.min(
    inputTokens,
    nestedCached ?? firstNumber(usage, ["cached_tokens", "cache_read_input_tokens"]) ?? 0,
  );
  if (!inputTokens && !outputTokens) return;
  collector.events.push({
    index: collector.events.length,
    model,
    inputTokens,
    cachedTokens,
    outputTokens,
    cost: calculateCost(inputTokens, cachedTokens, outputTokens, rates),
  });
}

function collectText(value: Record<string, unknown>, collector: Collector): void {
  for (const [key, child] of Object.entries(value)) {
    if (!TEXT_KEYS.has(key) || typeof child !== "string") continue;
    const normalized = normalizedText(child);
    if (normalized.length < 80) continue;
    collector.textCounts.set(normalized, (collector.textCounts.get(normalized) ?? 0) + 1);
  }
}

function stringField(
  value: Record<string, unknown>,
  key: string,
): string | undefined {
  const field = value[key];
  return typeof field === "string" ? field : undefined;
}

function toolCallValue(
  value: Record<string, unknown>,
): { name: string; argumentsValue: unknown } | undefined {
  const name = stringField(value, "name");
  const argumentsValue = value.arguments ?? value.input;
  if (!name || argumentsValue === undefined) return undefined;
  const type = typeof value.type === "string" ? value.type.toLowerCase() : "";
  const isToolCall = type.includes("call") || "arguments" in value;
  return isToolCall ? { name, argumentsValue } : undefined;
}

function collectToolSignal(value: Record<string, unknown>, collector: Collector): void {
  const toolCall = toolCallValue(value);
  if (!toolCall) return;
  const signature = `${toolCall.name}:${JSON.stringify(toolCall.argumentsValue)}`;
  const hash = stableHash(signature);
  const current = collector.toolCounts.get(hash);
  collector.toolCounts.set(hash, {
    name: toolCall.name,
    count: (current?.count ?? 0) + 1,
  });
}

function visitValue(
  value: unknown,
  inheritedModel: string,
  collector: Collector,
  rates: RateCard,
): void {
  if (Array.isArray(value)) {
    for (const item of value) visitValue(item, inheritedModel, collector, rates);
    return;
  }
  if (!isRecord(value)) return;
  const model = typeof value.model === "string" ? value.model : inheritedModel;
  addUsageEvent(value, model, collector, rates);
  collectText(value, collector);
  collectToolSignal(value, collector);
  for (const [key, child] of Object.entries(value)) {
    if (key === "usage" || key === "model") continue;
    visitValue(child, model, collector, rates);
  }
}

function parseSource(source: string): {
  roots: unknown[];
  parseErrors: ParseIssue[];
} {
  const trimmed = source.trim();
  if (!trimmed) {
    return { roots: [], parseErrors: [{ line: 1, message: "Input is empty." }] };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return { roots: Array.isArray(parsed) ? parsed : [parsed], parseErrors: [] };
  } catch {
    const roots: unknown[] = [];
    const parseErrors: ParseIssue[] = [];
    source.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      try {
        const parsed: unknown = JSON.parse(line);
        if (Array.isArray(parsed)) roots.push(...parsed);
        else roots.push(parsed);
      } catch (error) {
        parseErrors.push({
          line: index + 1,
          message: error instanceof Error ? error.message : "Invalid JSON value.",
        });
      }
    });
    return { roots, parseErrors };
  }
}

function buildModelSummaries(events: UsageEvent[]): ModelSummary[] {
  const models = new Map<string, ModelSummary>();
  for (const event of events) {
    const current = models.get(event.model) ?? {
      model: event.model,
      inputTokens: 0,
      cachedTokens: 0,
      outputTokens: 0,
      cost: 0,
    };
    current.inputTokens += event.inputTokens;
    current.cachedTokens += event.cachedTokens;
    current.outputTokens += event.outputTokens;
    current.cost = Math.round((current.cost + event.cost) * 1_000_000) / 1_000_000;
    models.set(event.model, current);
  }
  return [...models.values()];
}

function toolFindings(collector: Collector): Finding[] {
  return [...collector.toolCounts.values()]
    .filter((signal) => signal.count >= 3)
    .map((signal) => ({
      id: "loop.repeated-tool-call",
      severity: "warning" as const,
      title: "Repeated tool call",
      detail: `${signal.name} used the same arguments ${signal.count} times.`,
      suggestion: "Reuse the last result or stop after a bounded retry count.",
      count: signal.count,
    }));
}

function textFindings(collector: Collector): Finding[] {
  return [...collector.textCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([text, count]) => ({
      id: "context.repeated-block",
      severity: "warning" as const,
      title: "Repeated context block",
      detail: `A long content block repeated ${count} times (${stableHash(text)}).`,
      suggestion: "Reference the block once or replace it with a stable identifier.",
      count,
    }));
}

function spikeFindings(events: UsageEvent[]): Finding[] {
  const findings: Finding[] = [];
  for (let index = 1; index < events.length; index += 1) {
    const previous = events[index - 1].inputTokens;
    const current = events[index].inputTokens;
    if (previous > 0 && current > previous * 1.75 && current - previous >= 5000) {
      findings.push({
        id: "context.spike",
        severity: "warning",
        title: "Large context jump",
        detail: `Input tokens rose from ${previous} to ${current}.`,
        suggestion: "Check for a large tool result or duplicated context before continuing.",
        eventIndex: index,
      });
    }
  }
  return findings;
}

export function analyzeTrace(source: string, rates: RateCard): TraceReport {
  const { roots, parseErrors } = parseSource(source);
  const collector: Collector = {
    events: [],
    textCounts: new Map(),
    toolCounts: new Map(),
  };
  for (const root of roots) visitValue(root, "unknown", collector, rates);
  const totals = collector.events.reduce(
    (total, event) => ({
      inputTokens: total.inputTokens + event.inputTokens,
      cachedTokens: total.cachedTokens + event.cachedTokens,
      outputTokens: total.outputTokens + event.outputTokens,
      cost: Math.round((total.cost + event.cost) * 1_000_000) / 1_000_000,
    }),
    { inputTokens: 0, cachedTokens: 0, outputTokens: 0, cost: 0 },
  );
  return {
    events: collector.events,
    totals,
    models: buildModelSummaries(collector.events),
    contextSeries: collector.events.map((event) => event.inputTokens),
    findings: [
      ...toolFindings(collector),
      ...textFindings(collector),
      ...spikeFindings(collector.events),
    ],
    parseErrors,
    rates,
  };
}

function findingSection(finding: Finding): string[] {
  return [
    `### ${finding.severity.toUpperCase()}: ${finding.title}`,
    "",
    finding.detail,
    "",
    `**Suggested action:** ${finding.suggestion}`,
    "",
  ];
}

export function renderTraceReport(report: TraceReport, fileName: string): string {
  const lines = [
    "# LoopLedger Report",
    "",
    `**Trace:** \`${fileName}\``,
    `**Input tokens:** ${report.totals.inputTokens.toLocaleString()}`,
    `**Cached tokens:** ${report.totals.cachedTokens.toLocaleString()}`,
    `**Output tokens:** ${report.totals.outputTokens.toLocaleString()}`,
    `**Estimated cost:** $${report.totals.cost.toFixed(4)}`,
    `**Generated:** ${new Date().toISOString()}`,
    "",
    "## Models",
    "",
    "| Model | Input | Cached | Output | Cost |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const model of report.models) {
    lines.push(
      `| ${model.model} | ${model.inputTokens} | ${model.cachedTokens} | ` +
        `${model.outputTokens} | $${model.cost.toFixed(4)} |`,
    );
  }
  lines.push("", "## Signals", "");
  if (report.findings.length) {
    for (const finding of report.findings) lines.push(...findingSection(finding));
  } else {
    lines.push("No repeated-call or context-growth signals were detected.", "");
  }
  lines.push(
    "## Scope",
    "",
    "Static usage analysis only. Costs use the supplied rate card and do not",
    "replace provider billing records.",
    "",
  );
  return lines.join("\n");
}
