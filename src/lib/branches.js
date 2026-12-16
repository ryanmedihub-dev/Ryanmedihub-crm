// Circular with entities.js on purpose; both only use each other inside function bodies.
import { mergeBranchFilter, sessionEntity } from "./entities.js";

export const MAIN_BRANCHES = ["Delhi", "Mumbai", "Hyderabad", "Noida", "Gurgaon"];

export const COLLAB_BRANCHES = [
  "Patna",
  "Gujarat",
  "Kolkata",
  "Ahmedabad",
  "Jaipur",
  "Bengaluru",
  "Pune",
  "Lucknow",
  "Chennai",
  "Jammu",
  "Kashmir",
  "Ranchi",
  "Prayagraj",
  "Chandigarh",
  "Jalandhar",
  "Indore",
  "Bhopal",
  "Nagpur",
  "Dehradun",
];

export const ALL_BRANCHES = [...MAIN_BRANCHES, ...COLLAB_BRANCHES];

// { finance: true } additionally narrows the filter to the session's entity (Ryan / La Dolce).
// Without it the behaviour is unchanged — patients, leads and HR are shared across entities.
export function resolveBranchFilter(session, requestedBranch, field = "branch", { finance = false } = {}) {
  const filter = branchFilterFor(session, requestedBranch, field);
  return finance ? mergeBranchFilter(sessionEntity(session), filter, field) : filter;
}

// The same rule as resolveBranchFilter for one branch: "Collab" → any collab city, "All" → any
// branch, otherwise exactly the user's own.
export function branchInScope(user, branch) {
  if (user?.branch === "Collab") return COLLAB_BRANCHES.includes(branch);
  return user?.branch === "All" || (!!branch && branch === user?.branch);
}

function branchFilterFor(session, requestedBranch, field) {
  const userBranch = session?.user?.branch;

  if (userBranch === "Collab") {
    if (requestedBranch && COLLAB_BRANCHES.includes(requestedBranch)) {
      return { [field]: requestedBranch };
    }
    return { [field]: { $in: COLLAB_BRANCHES } };
  }

  if (userBranch && userBranch !== "All") {
    return { [field]: userBranch };
  }

  if (requestedBranch) {
    return { [field]: requestedBranch };
  }

  return {};
}
