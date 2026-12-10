import { el } from "../dom.js";

export interface TableSpec {
  caption: string;
  columns: string[];
  rows: string[][];
  numeric?: number[];
  rowHeader?: boolean;
  rowClass?: (index: number) => string | undefined;
  rowNote?: (index: number) => string | undefined;
}

export function dataTable(doc: Document, spec: TableSpec): HTMLDivElement {
  const numeric = new Set(spec.numeric ?? []);
  const head = el(doc, "tr");
  for (const column of spec.columns) {
    head.append(el(doc, "th", { scope: "col" }, column));
  }
  const body = el(doc, "tbody");
  spec.rows.forEach((row, index) => {
    const tr = el(doc, "tr");
    const extra = spec.rowClass?.(index);
    if (extra) tr.className = extra;
    row.forEach((cell, cellIndex) => {
      const label = spec.columns[cellIndex] ?? "";
      const className = numeric.has(cellIndex) ? "gp-num" : "";
      if (spec.rowHeader && cellIndex === 0) {
        const th = el(doc, "th", { scope: "row", "data-label": label }, cell);
        if (className) th.className = className;
        tr.append(th);
        return;
      }
      const td = el(doc, "td", { "data-label": label }, cell);
      if (className) td.className = className;
      const note = cellIndex === row.length - 1 ? spec.rowNote?.(index) : undefined;
      if (note) td.append(el(doc, "span", { class: "gp-cell-note" }, note));
      tr.append(td);
    });
    body.append(tr);
  });
  const table = el(doc, "table", { class: "gp-table" }, el(doc, "caption", {}, spec.caption), el(doc, "thead", {}, head), body);
  return el(doc, "div", { class: "gp-table-wrap", tabindex: "0", role: "region", "aria-label": spec.caption }, table);
}
