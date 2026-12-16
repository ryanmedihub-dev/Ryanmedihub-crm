import { logRows } from "@/lib/owner/ai/logs";

// The assistant's activity (its own page offers it; not on the Downloads page).
export const AI_DATASETS = [
  {
    id: "ai.logs",
    department: "tools",
    title: "AI assistant activity",
    description: "Every question asked to the assistant in the period: channel, tools it used, tokens, time and feedback.",
    filters: ["period", "channel", "feedback", "q", "failed"],
    columns: [
      { key: "at", label: "Asked at", type: "datetime" },
      { key: "channel", label: "Channel" },
      { key: "userKey", label: "Asked by" },
      { key: "question", label: "Question" },
      { key: "answer", label: "Answer" },
      { key: "tools", label: "Tools used" },
      { key: "tokens", label: "Tokens", type: "number" },
      { key: "seconds", label: "Seconds", type: "number" },
      { key: "feedback", label: "Feedback" },
      { key: "error", label: "Error" },
    ],
    maxRows: 50_000,
    query: (f) => logRows(f),
  },
];
