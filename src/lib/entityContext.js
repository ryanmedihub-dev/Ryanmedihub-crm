// Server-only entity context: which books (Ryan / La Dolce / combined) a request is scoped to.
import { cookies } from "next/headers";
import { requireSession } from "@/lib/apiGuard";
import {
  ENTITIES, ENTITY, ENTITY_COOKIE, branchAllowed, defaultEntityFor, entityBranchFilter,
  isMultiEntityRole, mergeBranchFilter, parseEntity, sessionEntity,
} from "@/lib/entities";

// Fixed-entity users: their own entity — the cookie is never trusted for them.
// super-admin / owner: the switcher cookie, default ALL.
export async function resolveActiveEntity(session) {
  const user = session?.user || {};
  if (!isMultiEntityRole(user.role)) return parseEntity(user.entity) || defaultEntityFor(user);
  const jar = await cookies();
  const chosen = parseEntity(jar.get(ENTITY_COOKIE)?.value);
  return chosen || ENTITY.ALL;
}

// Same contract as requireSession: { session } or { error }. Adds session.user.activeEntity.
export async function getScopedSession(allowedRoles) {
  const result = await requireSession(allowedRoles);
  if (result.error) return result;
  result.session.user.activeEntity = await resolveActiveEntity(result.session);
  return result;
}

export function scopedFilter(session, field = "branch") {
  return entityBranchFilter(sessionEntity(session), field);
}

export function scopedMerge(session, filter, field = "branch") {
  return mergeBranchFilter(sessionEntity(session), filter, field);
}

export class EntityError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "EntityError";
    this.status = status;
  }
}

// Multi-entity users may write any branch (the document's branch decides its entity).
// Fixed users may only write branches of their own entity.
export function assertWritableBranch(session, branch) {
  const user = session?.user || {};
  if (isMultiEntityRole(user.role)) return;
  const own = parseEntity(user.entity) || defaultEntityFor(user);
  if (branchAllowed(own, branch)) return;
  const other = own === ENTITY.LADOLCE ? ENTITY.RYAN : ENTITY.LADOLCE;
  const name = (e) => (e === ENTITY.LADOLCE ? `${ENTITIES.LADOLCE.label} (${ENTITIES.LADOLCE.branches.join(", ")})` : ENTITIES.RYAN.label);
  throw new EntityError(
    403,
    `This entry belongs to ${name(other)}. Your account can only record ${ENTITIES[own].label} entries.`,
  );
}
