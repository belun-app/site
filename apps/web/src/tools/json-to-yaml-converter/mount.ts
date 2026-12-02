import {
  type JsonYamlDirection,
  convertJsonYaml,
} from "@belun/tool-engines/convert/json-to-yaml-converter";
import { bindCopy } from "../../lib/copy";
import { formatInt } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const input = container.querySelector<HTMLTextAreaElement>("[data-input]");
  const output = container.querySelector<HTMLTextAreaElement>("[data-output]");
  if (!input || !output) return;

  const directionSel = container.querySelector<HTMLSelectElement>("[data-direction]");
  const btnSwap = container.querySelector<HTMLButtonElement>("[data-btn-swap]");
  const btnCopy = container.querySelector<HTMLButtonElement>("[data-btn-copy]");
  const btnDownload = container.querySelector<HTMLButtonElement>("[data-btn-download]");
  const btnClear = container.querySelector<HTMLButtonElement>("[data-btn-clear]");
  const elError = container.querySelector<HTMLElement>("[data-error]");
  const elLines = container.querySelector<HTMLElement>("[data-lines]");
  const elChars = container.querySelector<HTMLElement>("[data-chars]");
  const elInputLabel = container.querySelector<HTMLElement>("[data-input-label]");
  const elOutputLabel = container.querySelector<HTMLElement>("[data-output-label]");

  function direction(): JsonYamlDirection {
    return directionSel?.value === "yaml-to-json" ? "yaml-to-json" : "json-to-yaml";
  }

  function updateLabels() {
    const toYaml = direction() === "json-to-yaml";
    if (elInputLabel) {
      elInputLabel.textContent = toYaml
        ? (elInputLabel.dataset.jsonLabel ?? "JSON")
        : (elInputLabel.dataset.yamlLabel ?? "YAML");
    }
    if (elOutputLabel) {
      elOutputLabel.textContent = toYaml
        ? (elOutputLabel.dataset.yamlLabel ?? "YAML")
        : (elOutputLabel.dataset.jsonLabel ?? "JSON");
    }
    if (input) {
      input.placeholder = toYaml
        ? (input.dataset.jsonPlaceholder ?? "")
        : (input.dataset.yamlPlaceholder ?? "");
    }
  }

  function run() {
    const result = convertJsonYaml(input.value, direction());

    if (result.error) {
      output.value = "";
      if (elError) {
        elError.textContent = result.error;
        elError.classList.remove("hidden");
      }
    } else {
      output.value = result.output;
      if (elError) {
        elError.textContent = "";
        elError.classList.add("hidden");
      }
    }
    if (elLines) elLines.textContent = formatInt(result.outputLines);
    if (elChars) elChars.textContent = formatInt(result.outputCharacters);
  }

  input.addEventListener("input", run);
  directionSel?.addEventListener("change", () => {
    updateLabels();
    run();
  });

  if (btnSwap) {
    btnSwap.addEventListener("click", () => {
      if (directionSel) {
        directionSel.value =
          directionSel.value === "json-to-yaml" ? "yaml-to-json" : "json-to-yaml";
      }
      if (output.value) input.value = output.value;
      updateLabels();
      run();
    });
  }

  bindCopy(btnCopy, () => output.value);

  if (btnDownload) {
    btnDownload.addEventListener("click", () => {
      if (!output.value) return;
      const toYaml = direction() === "json-to-yaml";
      const blob = new Blob([output.value], {
        type: toYaml ? "application/yaml;charset=utf-8" : "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = toYaml ? "data.yaml" : "data.json";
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
      if (elLines) elLines.textContent = "0";
      if (elChars) elChars.textContent = "0";
    });
  }

  updateLabels();
  run();
}
