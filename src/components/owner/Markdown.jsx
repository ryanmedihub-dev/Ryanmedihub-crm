// The small markdown the assistant writes: paragraphs, headings, lists, tables, **bold**, *italic*,
// `code`. Builds React elements only (no HTML from the text), so nothing in an answer can run.
import { Fragment } from "react";

function inline(text, key = "i") {
  const out = [];
  const rx = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  for (const m of text.matchAll(rx)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${key}-${m.index}`;
    if (t.startsWith("**") || t.startsWith("__")) out.push(<strong key={k} className="font-semibold text-gray-900">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-gray-100 px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const isRule = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
const NUMBER = /^[-+]?[₹\d][\d,.\s%₹LCrK]*$/;

export default function Markdown({ text = "" }) {
  const lines = String(text).replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (line.trim().startsWith("|") && isRule(lines[i + 1] || "")) {
      const head = cells(line);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i += 1) rows.push(cells(lines[i]));
      const right = head.map((_, c) => rows.length > 0 && rows.every((r) => !r[c] || NUMBER.test(r[c])));
      blocks.push(
        <div key={i} className="my-2 overflow-x-auto rounded-lg border border-gray-200">
          <table className="min-w-full text-[13px]">
            <thead className="bg-gray-50"><tr>{head.map((h, j) => <th key={j} className={`px-3 py-1.5 font-medium text-gray-600 ${right[j] ? "text-right" : "text-left"}`}>{inline(h)}</th>)}</tr></thead>
            <tbody className="divide-y divide-gray-100">{rows.map((r, j) => <tr key={j}>{head.map((_, c) => <td key={c} className={`px-3 py-1.5 ${right[c] ? "text-right tabular-nums" : ""}`}>{inline(r[c] || "", `${j}${c}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)/);
    if (heading) {
      blocks.push(<p key={i} className="mt-3 font-semibold text-gray-900">{inline(heading[2])}</p>);
      i += 1;
      continue;
    }
    const listRx = /^\s*([-*•]|\d+[.)])\s+/;
    if (listRx.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items = [];
      for (; i < lines.length && listRx.test(lines[i]); i += 1) items.push(lines[i].replace(listRx, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(<List key={i} className={`my-1 space-y-0.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}`}>{items.map((t, j) => <li key={j}>{inline(t, `${i}${j}`)}</li>)}</List>);
      continue;
    }
    const para = [];
    for (; i < lines.length && lines[i].trim() && !listRx.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !(lines[i].trim().startsWith("|") && isRule(lines[i + 1] || "")); i += 1) para.push(lines[i]);
    blocks.push(<p key={i} className="my-1.5">{para.map((t, j) => <Fragment key={j}>{j > 0 && <br />}{inline(t, `${i}${j}`)}</Fragment>)}</p>);
  }
  return <div className="text-sm leading-relaxed text-gray-800">{blocks}</div>;
}
