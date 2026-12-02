import {
  type PaceSolveFor,
  type PaceUnit,
  calculatePace,
  formatPace,
  formatTime,
} from "@belun/tool-engines/math/pace-calculator";
import { bindArrowStep, formatNumber, readNumOr, writeNum } from "../../lib/num";

export function mount(container: HTMLElement): void {
  const solveSelect = container.querySelector<HTMLSelectElement>("[data-solve]");
  const unitSelect = container.querySelector<HTMLSelectElement>("[data-unit]");
  const distanceInput = container.querySelector<HTMLInputElement>("[data-distance]");
  const hoursInput = container.querySelector<HTMLInputElement>("[data-hours]");
  const minutesInput = container.querySelector<HTMLInputElement>("[data-minutes]");
  const secondsInput = container.querySelector<HTMLInputElement>("[data-seconds]");
  const paceMinInput = container.querySelector<HTMLInputElement>("[data-pace-min]");
  const paceSecInput = container.querySelector<HTMLInputElement>("[data-pace-sec]");
  if (
    !solveSelect ||
    !unitSelect ||
    !distanceInput ||
    !hoursInput ||
    !minutesInput ||
    !secondsInput ||
    !paceMinInput ||
    !paceSecInput
  ) {
    return;
  }

  const get = (attr: string) => container.querySelector<HTMLElement>(`[${attr}]`);
  const outs = {
    paceKm: get("data-out-pace-km"),
    paceMi: get("data-out-pace-mi"),
    time: get("data-out-time"),
    distance: get("data-out-distance"),
    speedKmh: get("data-out-speed-kmh"),
    speedMph: get("data-out-speed-mph"),
    splitsWrap: get("data-splits-wrap"),
    splitsBody: get("data-splits-body"),
    splitUnit: get("data-split-unit"),
  };
  const groups = {
    distance: get("data-group-distance"),
    time: get("data-group-time"),
    pace: get("data-group-pace"),
  };

  const num = (input: HTMLInputElement): number => readNumOr(input, 0);

  function setGroupState(group: HTMLElement | null, solved: boolean) {
    if (!group) return;
    group.classList.toggle("opacity-50", solved);
    for (const field of group.querySelectorAll<HTMLInputElement>("input")) {
      field.disabled = solved;
    }
  }

  function update() {
    const solveFor = solveSelect.value as PaceSolveFor;
    const unit = unitSelect.value as PaceUnit;

    setGroupState(groups.distance, solveFor === "distance");
    setGroupState(groups.time, solveFor === "time");
    setGroupState(groups.pace, solveFor === "pace");

    const result = calculatePace({
      solveFor,
      unit,
      distance: num(distanceInput),
      timeSeconds: num(hoursInput) * 3600 + num(minutesInput) * 60 + num(secondsInput),
      paceSeconds: num(paceMinInput) * 60 + num(paceSecInput),
    });

    const unitLabel =
      unit === "km" ? (container.dataset.unitKm ?? "km") : (container.dataset.unitMi ?? "mi");
    const round2 = (value: number) => Math.round(value * 100) / 100;
    if (outs.paceKm) {
      outs.paceKm.textContent = result.valid ? formatPace(result.paceSecondsPerKm) : "—";
    }
    if (outs.paceMi) {
      outs.paceMi.textContent = result.valid ? formatPace(result.paceSecondsPerMi) : "—";
    }
    if (outs.time) outs.time.textContent = result.valid ? formatTime(result.totalSeconds) : "—";
    if (outs.distance) {
      outs.distance.textContent = result.valid
        ? `${formatNumber(round2(result.distance))} ${unitLabel}`
        : "—";
    }
    if (outs.speedKmh) {
      outs.speedKmh.textContent = result.valid ? formatNumber(round2(result.speedKmh)) : "—";
    }
    if (outs.speedMph) {
      outs.speedMph.textContent = result.valid ? formatNumber(round2(result.speedMph)) : "—";
    }

    if (outs.splitUnit) outs.splitUnit.textContent = unitLabel;
    if (outs.splitsWrap && outs.splitsBody) {
      if (result.valid && result.splits.length > 0) {
        outs.splitsWrap.classList.remove("hidden");
        outs.splitsBody.textContent = "";
        for (const split of result.splits) {
          const row = document.createElement("tr");
          row.className = "border-t border-zinc-100 dark:border-zinc-800";
          const distCell = document.createElement("td");
          distCell.className = "px-4 py-2 tabular-nums";
          distCell.textContent = `${formatNumber(split.distance)} ${unitLabel}`;
          const timeCell = document.createElement("td");
          timeCell.className = "px-4 py-2 text-right tabular-nums";
          timeCell.textContent = formatTime(split.cumulativeSeconds);
          row.append(distCell, timeCell);
          outs.splitsBody.appendChild(row);
        }
      } else {
        outs.splitsWrap.classList.add("hidden");
      }
    }
  }

  for (const preset of container.querySelectorAll<HTMLButtonElement>("[data-preset]")) {
    preset.addEventListener("click", () => {
      const km = preset.getAttribute("data-preset");
      if (!km) return;
      unitSelect.value = "km";
      writeNum(distanceInput, Number(km), 3);
      if (solveSelect.value === "distance") solveSelect.value = "pace";
      update();
    });
  }

  const inputs = [
    solveSelect,
    unitSelect,
    distanceInput,
    hoursInput,
    minutesInput,
    secondsInput,
    paceMinInput,
    paceSecInput,
  ];
  for (const input of inputs) {
    input.addEventListener("input", update);
    input.addEventListener("change", update);
    bindArrowStep(input, { min: 0 });
  }
  update();
}
