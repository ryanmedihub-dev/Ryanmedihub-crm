// Budgets of the owner assistant (part 10). Env values are read per call so tests can set them.
export const MAX_ROUNDS = 8; // model ↔ tools round trips per question
export const OPENAI_TIMEOUT_MS = 60_000;
export const TOOL_TIMEOUT_MS = 15_000;
export const TOTAL_TIMEOUT_MS = 110_000;
export const TOOL_ROWS = 50; // rows of a tool result shown to the model
export const TOOL_CHARS = 12_000; // serialised tool result cap
export const QUERY_ROWS = 200; // query_data final $limit
export const QUERY_STAGES = 15;
export const QUERY_MS = 15_000;
export const EXPORT_QUERY_ROWS = 50_000;
export const HISTORY_TURNS = 12; // past messages sent with a question
export const KEEP_MESSAGES = 30; // messages kept on a conversation

export const aiEnabled = () => process.env.OWNER_AI_ENABLED === "true";
export const freeformEnabled = () => process.env.OWNER_AI_FREEFORM !== "false";
export const aiModel = () => process.env.OWNER_AI_MODEL || process.env.AI_REVIEW_MODEL || "gpt-5.5"; // same fallback as lib/aiReview.js
export const dailyTokenLimit = () => Number(process.env.OWNER_AI_DAILY_TOKEN_LIMIT) || 2_000_000;
