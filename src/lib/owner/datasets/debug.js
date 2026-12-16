// A three-row dataset to try the export engine. Not registered in production.
export const DEBUG_DATASETS = process.env.NODE_ENV === "production" ? [] : [
  {
    id: "debug.ping",
    department: "debug",
    title: "Export test",
    description: "Three fixed rows that exercise every column type.",
    filters: ["period:date"],
    columns: [
      { key: "name", label: "Name" },
      { key: "amount", label: "Amount", type: "money" },
      { key: "at", label: "At", type: "datetime" },
    ],
    maxRows: 10,
    query: async () => [
      { name: "One", amount: 1234567.5, at: new Date("2026-12-01T00:00:00+05:30") },
      { name: "=1+1", amount: 0, at: null },
      { name: "Three", amount: -50, at: new Date("2026-12-31T23:59:00+05:30") },
    ],
  },
];
