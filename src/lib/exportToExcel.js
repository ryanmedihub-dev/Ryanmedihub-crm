
const INDIAN_CURRENCY_FORMAT = "#,##,##0.00";

function applyCurrencyFormat(ws, rows, currencyCols, firstDataRow = 2) {
  if (!currencyCols?.length || !rows.length) return;
  const headers = Object.keys(rows[0]);
  currencyCols.forEach((col) => {
    const colIdx = headers.indexOf(col);
    if (colIdx === -1) return;
    for (let r = 0; r < rows.length; r++) {
      const cellRef = `${String.fromCharCode(65 + colIdx)}${r + firstDataRow}`;
      if (ws[cellRef]) ws[cellRef].z = INDIAN_CURRENCY_FORMAT;
    }
  });
}

export async function fetchAllPages(buildUrl, rowsKey, { limit = 200, maxPages = 50, init } = {}) {
  const rows = [];
  let page = 1;
  let total = Infinity;

  while (page <= maxPages && rows.length < total) {
    const json = await fetch(buildUrl(page, limit), init).then((r) => r.json());
    const batch = json?.[rowsKey] || [];
    total = Number.isFinite(json?.total) ? json.total : rows.length + batch.length;
    rows.push(...batch);
    if (batch.length < limit) break;
    page++;
  }

  return { rows, truncated: rows.length < total };
}

// ── Whose books an export holds (Ryan Medihub / La Dolce / Combined) ──
const BOOKS = {
  RYAN: { label: "Ryan Medihub", slug: "RyanMedihub" },
  LADOLCE: { label: "La Dolce", slug: "LaDolce" },
  ALL: { label: "Combined (Ryan Medihub + La Dolce)", slug: "Combined" },
};
// The signed-in user's active books (fixed users: their own; super-admin / owner: the switcher).
export async function currentBooks() {
  try {
    const s = await fetch("/api/auth/session", { credentials: "include" }).then((r) => r.json());
    return BOOKS[s?.user?.activeEntity || s?.user?.entity] || null;
  } catch {
    return null;
  }
}
// "Payments_2026-12.xlsx" → "Payments_2026-12_LaDolce.xlsx"
export function booksFileName(filename, books) {
  if (!books) return filename;
  return /.xlsx$/i.test(filename) ? filename.replace(/.xlsx$/i, `_${books.slug}.xlsx`) : `${filename}_${books.slug}`;
}
// json_to_sheet with "Books: …" as the first row (data starts on row 2).
export function booksSheet(utils, rows, books, opts = {}) {
  if (!books) return utils.json_to_sheet(rows, opts);
  const ws = utils.json_to_sheet(rows, { ...opts, origin: "A2" });
  utils.sheet_add_aoa(ws, [[`Books: ${books.label}`]], { origin: "A1" });
  return ws;
}

// books: false for exports that are not books data (e.g. stock).
export async function exportWorkbook({ filename, sheets, books: withBooks = true, entity, asBase64 = false }) {
  const { utils, writeFile, write } = await import("xlsx");
  const books = entity ? BOOKS[entity] : withBooks ? await currentBooks() : null;
  filename = booksFileName(filename, books);
  const wb = utils.book_new();
  for (const { name, rows, colWidths, currencyCols } of sheets) {
    const ws = booksSheet(utils, rows, books, { cellDates: true });
    applyCurrencyFormat(ws, rows, currencyCols, books ? 3 : 2);
    if (colWidths) ws["!cols"] = colWidths.map((w) => ({ wch: w }));
    utils.book_append_sheet(wb, ws, String(name).slice(0, 31).replace(/[[\]:*?/\\]/g, " "));
  }
  if (asBase64) return { filename, base64: write(wb, { type: "base64", bookType: "xlsx" }) };
  writeFile(wb, filename);
}

export function filterProvenanceRows({ branch, dateFrom, dateTo }) {
  return [
    { Field: "Branch", Value: branch || "All" },
    { Field: "From", Value: dateFrom || "All time" },
    { Field: "To", Value: dateTo || "Today" },
    { Field: "Exported At", Value: new Date().toLocaleString("en-IN") },
  ];
}
