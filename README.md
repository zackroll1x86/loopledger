# LoopLedger

LoopLedger is a local-first budget and loop-risk inspector for agent traces.
Paste JSON, JSONL, or NDJSON usage records to estimate cost, inspect context
growth, and detect repeated calls or repeated long context blocks.

![LoopLedger interface](docs/screenshot.png)

## Features

- Reads JSON arrays, single JSON objects, JSONL, and NDJSON.
- Recognizes common `input_tokens`, `prompt_tokens`, `output_tokens`,
  `completion_tokens`, and nested cached-token fields.
- Uses a custom input, cached, and output rate card instead of hard-coded prices.
- Shows total cost, input tokens, output tokens, cache hit rate, and model totals.
- Charts input-token growth across usage events.
- Flags repeated tool calls, repeated long content, and large context jumps.
- Generates a sanitized Markdown report without including raw prompt text.

All analysis happens in the browser. Trace content is not sent to a server.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite and load a trace file.

## Input

Each JSON value can contain a nested `usage` object:

```json
{"model":"example-model","usage":{"input_tokens":18000,"output_tokens":1300}}
```

JSONL files can interleave usage records, function calls, and message records.
Invalid JSONL lines are reported without discarding valid records.

## Develop

```bash
npm run lint
npm test
npm run build
```

The parser and signal engine live in `src/traceAnalyzer.ts`. Core behavior is
covered by `src/traceAnalyzer.test.ts`.

## Scope

LoopLedger is a static review aid. Cost estimates depend on the rate card entered
by the user and may differ from provider billing. Loop findings are heuristics,
not proof of a defective agent run.

## License

MIT
