import { test } from "node:test";
import assert from "node:assert/strict";
import { MASCOTS, renderBody, renderFace, svgIdPrefix } from "./mascots.js";

const ids = (svg) => [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);

test("svgIdPrefix: valid SVG id characters, distinct per React id", () => {
  for (const r of [":r1:", "«r1»", ":R2a:"]) assert.match(svgIdPrefix(r), /^m[a-zA-Z0-9_-]+_$/);
  assert.notEqual(svgIdPrefix(":r1:"), svgIdPrefix(":r2:"));
});

test("two mascots on one page never share a gradient id, and every url(#…) points at its own", () => {
  for (const m of MASCOTS) {
    const a = renderBody(m.id, svgIdPrefix(":r1:"), "happy"), b = renderBody(m.id, svgIdPrefix(":r2:"), "happy");
    const shared = ids(a).filter((x) => ids(b).includes(x));
    assert.deepEqual(shared, [], m.id);
    for (const ref of [...a.matchAll(/url\(#([^)]+)\)/g)].map((x) => x[1])) assert.ok(ids(a).includes(ref), `${m.id}: ${ref}`);
  }
});

test("8 characters, each drawn for every mood", () => {
  assert.deepEqual(MASCOTS.map((m) => m.id), ["orb", "robo", "astro", "cubie", "jelly", "owl", "cloud", "pixel"]);
  for (const m of MASCOTS) for (const md of ["happy", "attentive", "worried", "alarmed"]) {
    assert.ok(renderBody(m.id, "u_", md).length > 100);
    assert.match(renderFace(m.face, md), /class="eyes"/);
  }
});
