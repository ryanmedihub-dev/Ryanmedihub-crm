// Which columns the Team table shows for each role tab. Client-safe.
const calls = process.env.NEXT_PUBLIC_OWNER_CALLS === "true" ? ["calls"] : []; // part 12
const SURGERY = ["name", "branch", "surgeries", "slots", "grafts"];
export const TEAM_COLUMN_SETS = {
  agents: ["name", "employeeId", "branch", "tl", "patientsAdded", "appointments", "consulted", "converted", "conversionRate", "revenue", ...calls],
  counsellors: ["name", "branch", "counselled", "counselConverted", "counselRate", "packageValue", "avgPackage"],
  doctors: SURGERY,
  technicians: SURGERY,
  other: ["name", "employeeId", "role", "branch", "tl", "doj", "tenure", "active", "baseSalary", "documentsComplete"],
};
export const columnSetFor = (group) => TEAM_COLUMN_SETS[group] || TEAM_COLUMN_SETS.other;
// The figure each tab's leaderboard ranks by (none for the other tabs).
export const LEADER_OF = { agents: { as: "agent", key: "revenue", format: "money", label: "Money earned" }, counsellors: { as: "counsellor", key: "counselConverted", format: "count", label: "Converted" }, doctors: { as: "surgery", key: "surgeries", format: "count", label: "Surgeries" }, technicians: { as: "surgery", key: "surgeries", format: "count", label: "Surgeries" } };
