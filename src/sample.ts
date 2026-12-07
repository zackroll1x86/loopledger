const REPEATED_BLOCK =
  "Retain the complete deployment checklist and repeat it in every agent turn " +
  "even when the checklist has not changed.";

export const SAMPLE_TRACE = [
  JSON.stringify({
    model: "gpt-5-codex",
    usage: {
      input_tokens: 18000,
      input_tokens_details: { cached_tokens: 4000 },
      output_tokens: 1300,
    },
  }),
  JSON.stringify({
    type: "function_call",
    name: "read_file",
    arguments: { path: "README.md" },
  }),
  JSON.stringify({
    type: "function_call",
    name: "read_file",
    arguments: { path: "README.md" },
  }),
  JSON.stringify({
    type: "function_call",
    name: "read_file",
    arguments: { path: "README.md" },
  }),
  JSON.stringify({
    model: "gpt-5-codex",
    usage: {
      input_tokens: 76000,
      input_tokens_details: { cached_tokens: 12000 },
      output_tokens: 2100,
    },
  }),
  JSON.stringify({ type: "message", text: REPEATED_BLOCK }),
  JSON.stringify({ type: "message", text: REPEATED_BLOCK }),
  JSON.stringify({
    model: "gpt-5-codex",
    usage: {
      input_tokens: 45000,
      input_tokens_details: { cached_tokens: 8000 },
      output_tokens: 1000,
    },
  }),
].join("\n");
