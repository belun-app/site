import {
  CURRENCIES,
  type InvoiceLineItem,
  type PageSetup,
  type RenderedPage,
  buildImagePdf,
  computeInvoice,
} from "@belun/tool-engines/file/invoice-generator";
import {
  bindArrowStep,
  formatMoney as fmtMoney,
  formatNumber,
  formatPercent,
  readNum,
} from "../../lib/num";

/** Amount in the invoice currency, written the way the page language writes money. */
function formatMoney(amount: number, currencyCode: string): string {
  const c = CURRENCIES.find((x) => x.code === currencyCode) ?? CURRENCIES[0];
  return fmtMoney(Number.isFinite(amount) ? amount : 0, c.symbol, { decimals: c.decimals ?? 2 });
}

const SCALE = 2; // 144 dpi supersample so text stays crisp in the PDF
const FONT_STACK = "Arial, 'Helvetica Neue', Helvetica, sans-serif";

const A4: PageSetup = {
  widthPt: 595.28,
  heightPt: 841.89,
  marginTopPt: 48,
  marginRightPt: 48,
  marginBottomPt: 48,
  marginLeftPt: 48,
};

const INPUT_CLASS =
  "w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 " +
  "px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100";

export function mount(container: HTMLElement): void {
  const itemsEl = container.querySelector<HTMLElement>("[data-items]");
  const addItemBtn = container.querySelector<HTMLButtonElement>("[data-btn-add-item]");
  const downloadBtn = container.querySelector<HTMLButtonElement>("[data-btn-download]");
  const subtotalEl = container.querySelector<HTMLElement>("[data-subtotal]");
  const discountAmountEl = container.querySelector<HTMLElement>("[data-discount-amount]");
  const taxAmountEl = container.querySelector<HTMLElement>("[data-tax-amount]");
  const totalEl = container.querySelector<HTMLElement>("[data-total]");
  const statusEl = container.querySelector<HTMLElement>("[data-status]");
  if (!itemsEl) return;

  const field = (name: string) =>
    container.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      `[data-${name}]`,
    );

  const fromName = field("from-name");
  const fromDetails = field("from-details");
  const toName = field("to-name");
  const toDetails = field("to-details");
  const invoiceNumber = field("invoice-number");
  const issueDate = field("issue-date");
  const dueDate = field("due-date");
  const currencySelect = field("currency") as HTMLSelectElement | null;
  const taxRate = field("tax-rate");
  const discount = field("discount");
  const notes = field("notes");

  const d = container.dataset;
  const t = {
    invoice: d.invoiceText ?? "INVOICE",
    from: d.fromText ?? "From",
    billTo: d.billToText ?? "Bill to",
    number: d.numberText ?? "Invoice #",
    issued: d.issuedText ?? "Date issued",
    due: d.dueText ?? "Due date",
    description: d.descriptionText ?? "Description",
    qty: d.qtyText ?? "Qty",
    price: d.priceText ?? "Unit price",
    amount: d.amountText ?? "Amount",
    subtotal: d.subtotalText ?? "Subtotal",
    discount: d.discountText ?? "Discount",
    tax: d.taxText ?? "Tax",
    total: d.totalText ?? "Total",
    notes: d.notesText ?? "Notes",
    itemPlaceholder: d.itemPlaceholderText ?? "Service or product description",
    generating: d.generatingText ?? "Generating…",
    failed: d.failedText ?? "Could not generate the PDF. Try again.",
    removeItem: d.removeItemText ?? "Remove item",
  };
  const locale = d.locale ?? "en-US";

  if (currencySelect && currencySelect.options.length === 0) {
    for (const c of CURRENCIES) {
      const opt = document.createElement("option");
      opt.value = c.code;
      opt.textContent = `${c.code} (${c.symbol})`;
      currencySelect.appendChild(opt);
    }
  }

  let downloadUrl: string | null = null;

  function currency(): string {
    return currencySelect?.value ?? "USD";
  }

  function numberValue(el: HTMLElement | null | undefined): number {
    const v = readNum(el as HTMLInputElement | null);
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }

  function readItems(): InvoiceLineItem[] {
    const rows = itemsEl ? [...itemsEl.querySelectorAll<HTMLElement>("[data-item-row]")] : [];
    return rows.map((row) => ({
      description: row.querySelector<HTMLInputElement>("[data-item-description]")?.value ?? "",
      quantity: numberValue(row.querySelector<HTMLInputElement>("[data-item-qty]")),
      unitPrice: numberValue(row.querySelector<HTMLInputElement>("[data-item-price]")),
    }));
  }

  function totals() {
    return computeInvoice(readItems(), numberValue(taxRate), numberValue(discount));
  }

  function updateTotals() {
    const result = totals();
    const cur = currency();
    if (subtotalEl) subtotalEl.textContent = formatMoney(result.subtotal, cur);
    if (discountAmountEl)
      discountAmountEl.textContent = `−${formatMoney(result.discountAmount, cur)}`;
    if (taxAmountEl) taxAmountEl.textContent = formatMoney(result.taxAmount, cur);
    if (totalEl) totalEl.textContent = formatMoney(result.total, cur);

    const rows = itemsEl ? [...itemsEl.querySelectorAll<HTMLElement>("[data-item-row]")] : [];
    rows.forEach((row, i) => {
      const amountEl = row.querySelector<HTMLElement>("[data-item-amount]");
      if (amountEl) amountEl.textContent = formatMoney(result.lines[i]?.amount ?? 0, cur);
    });
  }

  function addItemRow(focus = false) {
    if (!itemsEl) return;
    const row = document.createElement("div");
    row.dataset.itemRow = "";
    row.className = "flex flex-wrap items-center gap-2";

    const desc = document.createElement("input");
    desc.type = "text";
    desc.placeholder = t.itemPlaceholder;
    desc.dataset.itemDescription = "";
    desc.className = `${INPUT_CLASS} flex-1 min-w-40`;

    const qty = document.createElement("input");
    qty.type = "text";
    qty.inputMode = "decimal";
    qty.autocomplete = "off";
    qty.value = "1";
    qty.dataset.itemQty = "";
    qty.setAttribute("aria-label", t.qty);
    qty.className = `${INPUT_CLASS} w-20`;

    const price = document.createElement("input");
    price.type = "text";
    price.inputMode = "decimal";
    price.autocomplete = "off";
    price.placeholder = formatNumber(0, { decimals: 2 });
    price.dataset.itemPrice = "";
    price.setAttribute("aria-label", t.price);
    price.className = `${INPUT_CLASS} w-28`;

    const amount = document.createElement("span");
    amount.dataset.itemAmount = "";
    amount.className = "w-24 text-right text-sm tabular-nums text-zinc-600 dark:text-zinc-300";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", t.removeItem);
    remove.className =
      "px-3 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-700 " +
      "hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors";
    remove.addEventListener("click", () => {
      if (itemsEl.querySelectorAll("[data-item-row]").length > 1) row.remove();
      else {
        desc.value = "";
        qty.value = "1";
        price.value = "";
      }
      updateTotals();
    });

    for (const el of [desc, qty, price]) el.addEventListener("input", updateTotals);
    bindArrowStep(qty, { min: 0 });
    bindArrowStep(price, { min: 0 });
    row.append(desc, qty, price, amount, remove);
    itemsEl.appendChild(row);
    if (focus) desc.focus();
    updateTotals();
  }

  function formatDate(value: string): string {
    if (!value) return "";
    const parsed = new Date(`${value}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString(locale, { year: "numeric", month: "long", day: "numeric" });
  }

  /* ---------------- PDF drawing ---------------- */

  function render(): RenderedPage[] {
    const pageW = Math.round(A4.widthPt * SCALE);
    const pageH = Math.round(A4.heightPt * SCALE);
    const mL = A4.marginLeftPt * SCALE;
    const mR = A4.marginRightPt * SCALE;
    const mT = A4.marginTopPt * SCALE;
    const mB = A4.marginBottomPt * SCALE;
    const contentW = pageW - mL - mR;
    const rightX = pageW - mR;
    const bottomLimit = pageH - mB;

    const canvas = document.createElement("canvas");
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas context");

    const pages: RenderedPage[] = [];
    const cur = currency();
    const result = totals();

    const pt = (n: number) => n * SCALE;
    const setFont = (size: number, bold = false) => {
      ctx.font = `${bold ? "700" : "400"} ${pt(size)}px ${FONT_STACK}`;
    };

    function wrapText(text: string, maxW: number): string[] {
      const lines: string[] = [];
      for (const raw of (text ?? "").split("\n")) {
        const words = raw.split(/\s+/).filter(Boolean);
        if (words.length === 0) {
          lines.push("");
          continue;
        }
        let line = "";
        for (const word of words) {
          const probe = line.length > 0 ? `${line} ${word}` : word;
          if (line.length > 0 && ctx.measureText(probe).width > maxW) {
            lines.push(line);
            line = word;
          } else {
            line = probe;
          }
        }
        lines.push(line);
      }
      return lines;
    }

    let y = mT;

    const startPage = () => {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, pageW, pageH);
      ctx.textBaseline = "top";
      y = mT;
    };

    const finishPage = () => {
      const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
      const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const bin = atob(base64);
      const jpeg = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) jpeg[i] = bin.charCodeAt(i);
      pages.push({ jpeg, pxWidth: pageW, pxHeight: pageH });
    };

    // Column layout for the items table.
    const colAmountW = pt(80);
    const colPriceW = pt(75);
    const colQtyW = pt(45);
    const colDescW = contentW - colAmountW - colPriceW - colQtyW - pt(24);
    const xDesc = mL;
    const xQty = mL + colDescW + pt(8);
    const xPrice = xQty + colQtyW + pt(8);
    const xAmount = rightX;

    const drawTableHeader = () => {
      setFont(9, true);
      ctx.fillStyle = "#71717a";
      ctx.textAlign = "left";
      ctx.fillText(t.description.toUpperCase(), xDesc, y);
      ctx.textAlign = "right";
      ctx.fillText(t.qty.toUpperCase(), xQty + colQtyW, y);
      ctx.fillText(t.price.toUpperCase(), xPrice + colPriceW, y);
      ctx.fillText(t.amount.toUpperCase(), xAmount, y);
      ctx.textAlign = "left";
      y += pt(14);
      ctx.strokeStyle = "#18181b";
      ctx.lineWidth = pt(1);
      ctx.beginPath();
      ctx.moveTo(mL, y);
      ctx.lineTo(rightX, y);
      ctx.stroke();
      y += pt(8);
    };

    startPage();

    // Header: title + number on the left, dates on the right.
    setFont(24, true);
    ctx.fillStyle = "#18181b";
    ctx.fillText(t.invoice, mL, y);

    setFont(10);
    ctx.fillStyle = "#3f3f46";
    ctx.textAlign = "right";
    let metaY = y + pt(4);
    const number = (invoiceNumber as HTMLInputElement)?.value.trim() ?? "";
    if (number) {
      ctx.fillText(`${t.number} ${number}`, rightX, metaY);
      metaY += pt(14);
    }
    const issued = formatDate((issueDate as HTMLInputElement)?.value ?? "");
    if (issued) {
      ctx.fillText(`${t.issued}: ${issued}`, rightX, metaY);
      metaY += pt(14);
    }
    const due = formatDate((dueDate as HTMLInputElement)?.value ?? "");
    if (due) {
      ctx.fillText(`${t.due}: ${due}`, rightX, metaY);
      metaY += pt(14);
    }
    ctx.textAlign = "left";
    y += pt(34);
    y = Math.max(y, metaY + pt(10));

    // From / Bill-to blocks in two columns.
    const colW = (contentW - pt(20)) / 2;
    const blocks: Array<{ label: string; name: string; details: string; x: number }> = [
      {
        label: t.from,
        name: (fromName as HTMLInputElement)?.value.trim() ?? "",
        details: (fromDetails as HTMLTextAreaElement)?.value ?? "",
        x: mL,
      },
      {
        label: t.billTo,
        name: (toName as HTMLInputElement)?.value.trim() ?? "",
        details: (toDetails as HTMLTextAreaElement)?.value ?? "",
        x: mL + colW + pt(20),
      },
    ];
    let blockBottom = y;
    for (const block of blocks) {
      let by = y;
      setFont(9, true);
      ctx.fillStyle = "#71717a";
      ctx.fillText(block.label.toUpperCase(), block.x, by);
      by += pt(14);
      if (block.name) {
        setFont(12, true);
        ctx.fillStyle = "#18181b";
        for (const line of wrapText(block.name, colW)) {
          ctx.fillText(line, block.x, by);
          by += pt(16);
        }
      }
      setFont(10);
      ctx.fillStyle = "#3f3f46";
      for (const line of wrapText(block.details, colW)) {
        if (line === "" && by === y + pt(14)) continue;
        ctx.fillText(line, block.x, by);
        by += pt(14);
      }
      blockBottom = Math.max(blockBottom, by);
    }
    y = blockBottom + pt(24);

    drawTableHeader();

    // Item rows (only rows that have anything in them).
    const printable = result.lines.filter(
      (line) => line.description.trim() !== "" || line.amount > 0,
    );
    for (const line of printable) {
      setFont(10);
      const descLines = wrapText(line.description || "—", colDescW);
      const rowH = Math.max(1, descLines.length) * pt(14) + pt(8);
      if (y + rowH > bottomLimit) {
        finishPage();
        startPage();
        drawTableHeader();
      }
      ctx.fillStyle = "#18181b";
      descLines.forEach((dl, i) => {
        ctx.fillText(dl, xDesc, y + i * pt(14));
      });
      ctx.textAlign = "right";
      ctx.fillStyle = "#3f3f46";
      ctx.fillText(formatNumber(line.quantity, { maxDecimals: 3 }), xQty + colQtyW, y);
      ctx.fillText(formatMoney(line.unitPrice, cur), xPrice + colPriceW, y);
      ctx.fillStyle = "#18181b";
      ctx.fillText(formatMoney(line.amount, cur), xAmount, y);
      ctx.textAlign = "left";
      y += rowH;
      ctx.strokeStyle = "#e4e4e7";
      ctx.lineWidth = pt(0.5);
      ctx.beginPath();
      ctx.moveTo(mL, y - pt(4));
      ctx.lineTo(rightX, y - pt(4));
      ctx.stroke();
    }

    // Totals block, right-aligned.
    const totalsRows: Array<{ label: string; value: string; bold?: boolean }> = [
      { label: t.subtotal, value: formatMoney(result.subtotal, cur) },
    ];
    if (result.discountAmount > 0) {
      totalsRows.push({
        label: `${t.discount} (${formatPercent(Math.min(100, numberValue(discount)), { maxDecimals: 2 })})`,
        value: `−${formatMoney(result.discountAmount, cur)}`,
      });
    }
    if (result.taxAmount > 0) {
      totalsRows.push({
        label: `${t.tax} (${formatPercent(numberValue(taxRate), { maxDecimals: 2 })})`,
        value: formatMoney(result.taxAmount, cur),
      });
    }
    totalsRows.push({ label: t.total, value: formatMoney(result.total, cur), bold: true });

    const totalsH = totalsRows.length * pt(16) + pt(20);
    if (y + totalsH > bottomLimit) {
      finishPage();
      startPage();
    }
    y += pt(8);
    const labelX = rightX - pt(200);
    for (const row of totalsRows) {
      if (row.bold) {
        ctx.strokeStyle = "#18181b";
        ctx.lineWidth = pt(1);
        ctx.beginPath();
        ctx.moveTo(labelX, y - pt(2));
        ctx.lineTo(rightX, y - pt(2));
        ctx.stroke();
        y += pt(6);
        setFont(12, true);
      } else {
        setFont(10);
      }
      ctx.fillStyle = row.bold ? "#18181b" : "#3f3f46";
      ctx.fillText(row.label, labelX, y);
      ctx.textAlign = "right";
      ctx.fillText(row.value, rightX, y);
      ctx.textAlign = "left";
      y += pt(16);
    }

    // Notes.
    const noteText = (notes as HTMLTextAreaElement)?.value.trim() ?? "";
    if (noteText) {
      y += pt(16);
      const noteLines = wrapText(noteText, contentW);
      const notesH = pt(14) + noteLines.length * pt(14);
      if (y + notesH > bottomLimit) {
        finishPage();
        startPage();
      }
      setFont(9, true);
      ctx.fillStyle = "#71717a";
      ctx.fillText(t.notes.toUpperCase(), mL, y);
      y += pt(14);
      setFont(10);
      ctx.fillStyle = "#3f3f46";
      for (const line of noteLines) {
        if (y + pt(14) > bottomLimit) {
          finishPage();
          startPage();
        }
        ctx.fillText(line, mL, y);
        y += pt(14);
      }
    }

    finishPage();
    return pages;
  }

  function download() {
    if (statusEl) statusEl.textContent = t.generating;
    try {
      const pages = render();
      const pdf = buildImagePdf(pages, A4);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      const blob = new Blob([pdf as unknown as BlobPart], { type: "application/pdf" });
      downloadUrl = URL.createObjectURL(blob);
      const number = (invoiceNumber as HTMLInputElement)?.value.trim() ?? "";
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `invoice${number ? `-${number.replace(/[^\w-]+/g, "-")}` : ""}.pdf`;
      a.click();
      if (statusEl) statusEl.textContent = "";
    } catch {
      if (statusEl) statusEl.textContent = t.failed;
    }
  }

  // Default the issue date to today.
  if (issueDate && !(issueDate as HTMLInputElement).value) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    (issueDate as HTMLInputElement).value =
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  for (const el of [taxRate, discount]) el?.addEventListener("input", updateTotals);
  for (const el of [taxRate, discount]) {
    bindArrowStep(el as HTMLInputElement | null, { min: 0, max: 100 });
  }
  currencySelect?.addEventListener("change", updateTotals);
  addItemBtn?.addEventListener("click", () => addItemRow(true));
  downloadBtn?.addEventListener("click", download);

  addItemRow();
}
