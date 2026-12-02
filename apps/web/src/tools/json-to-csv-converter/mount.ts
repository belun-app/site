import { jsonToCsv } from "@belun/tool-engines/convert/json-to-csv-converter";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

const DELIMITERS: Record<string, string> = {
  comma: ",",
  semicolon: ";",
  tab: "\t",
};

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const delimiterSel = container.querySelector<HTMLSelectElement>("[data-delimiter]");
  const headerToggle = container.querySelector<HTMLInputElement>("[data-header]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnDownload = container.querySelector<HTMLButtonElement>("[data-btn-download]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elError = container.querySelector<HTMLElement>("[data-error]");
  const elRows = container.querySelector<HTMLElement>("[data-rows]");
  const elColumns = container.querySelector<HTMLElement>("[data-columns]");
  const errorPrefix = elError?.dataset.errorPrefix ?? "Invalid JSON";

  function run() {
    const delimiter = DELIMITERS[delimiterSel?.value ?? "comma"] ?? ",";
    const includeHeader = headerToggle ? headerToggle.checked : true;
    const result = jsonToCsv(input.value, { delimiter, includeHeader });

    if (result.error) {
      output.value = "";
      if (elError) {
        elError.textContent = `${errorPrefix}: ${result.error}`;
        elError.classList.remove("hidden");
      }
      if (elRows) elRows.textContent = "0";
      if (elColumns) elColumns.textContent = "0";
      return;
    }

    output.value = result.csv;
    if (elError) {
      elError.textContent = "";
      elError.classList.add("hidden");
    }
    if (elRows) elRows.textContent = formatInt(result.rows);
    if (elColumns) elColumns.textContent = formatInt(result.columns);
  }

  input.addEventListener("input", run);
  delimiterSel?.addEventListener("change", run);
  headerToggle?.addEventListener("change", run);

  bindCopy(btnCopy, () => output.value);

  if (btnDownload) {
    btnDownload.addEventListener("click", () => {
      if (!output.value) return;
      const blob = new Blob([output.value], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "data.csv";
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  if (btnClear) {
    btnClear.addEventListener("click", () => {
      input.value = "";
      output.value = "";
      if (elError) {
        elError.textContent = "";
        elError.classList.add("hidden");
      }
      if (elRows) elRows.textContent = "0";
      if (elColumns) elColumns.textContent = "0";
    });
  }

  run();
}
