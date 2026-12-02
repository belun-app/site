/** Table cells shared by the panels of the tool; text goes in as text, never as HTML. */
export function cell(content: string | Node): HTMLTableCellElement {
  const td = document.createElement("td");
  td.className = "py-2 pr-4 align-top break-words";
  td.append(content);
  return td;
}

export function row(...cells: HTMLTableCellElement[]): HTMLTableRowElement {
  const tr = document.createElement("tr");
  tr.className = "border-t border-zinc-100 dark:border-zinc-800";
  tr.append(...cells);
  return tr;
}
