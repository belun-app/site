import {
  type PomodoroTask,
  SPLIT_ABOVE,
  TASK_LIMITS,
  activeTask,
  cleanTaskTitle,
  parseTasks,
  taskSessionsLeft,
} from "@belun/tool-engines/utility/pomodoro-timer";
import { fill } from "../../lib/pomodoro-format";
import type { PomodoroScriptStrings } from "../../lib/pomodoro-strings";
import { KEYS, readStore, writeStore } from "./store";

const rowBtn =
  "min-h-9 min-w-9 px-2 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800";

export interface TaskPanel {
  list(): readonly PomodoroTask[];
  chosen(): string | null;
  active(): PomodoroTask | null;
  /** A session was finished: credit it to the active task. */
  credit(): void;
  /** Another tab changed the list. */
  reload(): void;
}

export function mountTasks(
  container: HTMLElement,
  s: PomodoroScriptStrings,
  onChange: () => void,
): TaskPanel {
  const $ = <T extends HTMLElement>(sel: string) => container.querySelector<T>(sel);
  const form = $<HTMLFormElement>("[data-task-form]");
  const titleInput = $<HTMLInputElement>("[data-task-title]");
  const estimateInput = $<HTMLInputElement>("[data-task-estimate]");
  const note = $("[data-task-note]");
  const listEl = $("[data-task-list]");
  const clearBtn = $<HTMLButtonElement>("[data-task-clear]");

  let tasks: PomodoroTask[] = parseTasks(readStore(KEYS.tasks));
  let chosenId: string | null = readStore(KEYS.chosen);

  function save() {
    writeStore(KEYS.tasks, tasks.length ? JSON.stringify(tasks) : null);
    writeStore(KEYS.chosen, chosenId);
    render();
    onChange();
  }

  function update(id: string, patch: Partial<PomodoroTask>) {
    tasks = tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
    save();
  }

  function button(text: string, name: string, action: string, onClick: () => void) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = rowBtn;
    b.textContent = text;
    b.setAttribute("aria-label", name);
    b.title = name;
    b.dataset.taskAction = action;
    b.addEventListener("click", onClick);
    return b;
  }

  function render() {
    if (!listEl) return;
    const active = activeTask(tasks, chosenId);
    // Rebuilding the list drops the focus: put it back on the same control of the same task.
    const focused = document.activeElement as HTMLElement | null;
    const back = listEl.contains(focused)
      ? {
          id: focused?.closest<HTMLElement>("[data-task]")?.dataset.task,
          action: focused?.dataset.taskAction,
        }
      : null;
    listEl.replaceChildren();
    for (const task of tasks) {
      const li = document.createElement("li");
      li.dataset.task = task.id;
      li.className = `flex items-center gap-2 rounded-lg px-2 py-1 ${
        task === active ? "bg-zinc-100 dark:bg-zinc-800" : ""
      }`;
      if (task === active) li.setAttribute("aria-current", "true");

      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "size-4 flex-none";
      box.checked = task.closed;
      box.dataset.taskAction = "close";
      box.setAttribute("aria-label", fill(s.closeTask, { title: task.title }));
      box.addEventListener("change", () => update(task.id, { closed: box.checked }));

      const name = document.createElement("button");
      name.type = "button";
      name.className = `grow min-w-0 text-left text-sm [overflow-wrap:anywhere] py-1.5 ${
        task.closed ? "line-through text-zinc-500 dark:text-zinc-400" : ""
      }`;
      name.textContent = task.title;
      name.title = fill(s.chooseTask, { title: task.title });
      name.dataset.taskAction = "choose";
      name.addEventListener("click", () => {
        chosenId = task.id;
        if (task.closed) update(task.id, { closed: false });
        else save();
      });

      const count = document.createElement("span");
      count.className =
        "flex-none text-xs tabular-nums whitespace-nowrap text-zinc-600 dark:text-zinc-400";
      count.textContent = fill(s.taskProgress, { done: task.done, estimate: task.estimate });

      const less = button("−", `${task.title}: −1`, "less", () =>
        update(task.id, { estimate: Math.max(1, task.estimate - 1) }),
      );
      const more = button("+", `${task.title}: +1`, "more", () =>
        update(task.id, { estimate: Math.min(TASK_LIMITS.estimate, task.estimate + 1) }),
      );
      const remove = button("✕", fill(s.removeTask, { title: task.title }), "remove", () => {
        const at = tasks.indexOf(task);
        tasks = tasks.filter((t) => t.id !== task.id);
        save();
        const rows = listEl.querySelectorAll<HTMLElement>('[data-task-action="remove"]');
        (rows[Math.min(at, rows.length - 1)] ?? titleInput)?.focus();
      });
      li.append(box, name, count, less, more, remove);
      listEl.append(li);
    }
    if (back?.id && back.action) {
      const row = Array.from(listEl.children).find(
        (el) => (el as HTMLElement).dataset.task === back.id,
      );
      row?.querySelector<HTMLElement>(`[data-task-action="${back.action}"]`)?.focus();
    }
    if (clearBtn) clearBtn.hidden = !tasks.some((t) => t.closed);
    if (note && note.textContent !== s.tooMany)
      note.textContent = tasks.some((t) => !t.closed && t.estimate > SPLIT_ABOVE) ? s.split : "";
  }

  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    const title = cleanTaskTitle(titleInput?.value ?? "");
    if (!title) {
      titleInput?.focus();
      return;
    }
    if (tasks.length >= TASK_LIMITS.tasks) {
      if (note) note.textContent = s.tooMany;
      return;
    }
    if (note) note.textContent = "";
    const raw = Math.floor(Number(estimateInput?.value || 1));
    const estimate = Math.min(TASK_LIMITS.estimate, Math.max(1, Number.isFinite(raw) ? raw : 1));
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    tasks = [...tasks, { id, title, estimate, done: 0, closed: false }];
    if (titleInput) titleInput.value = "";
    if (estimateInput) estimateInput.value = "1";
    save();
    titleInput?.focus();
  });

  clearBtn?.addEventListener("click", () => {
    tasks = tasks.filter((t) => !t.closed);
    if (note) note.textContent = "";
    save();
    titleInput?.focus();
  });

  render();

  return {
    list: () => tasks,
    chosen: () => chosenId,
    active: () => activeTask(tasks, chosenId),
    credit() {
      const task = activeTask(tasks, chosenId);
      if (task) update(task.id, { done: task.done + 1 });
    },
    reload() {
      tasks = parseTasks(readStore(KEYS.tasks));
      chosenId = readStore(KEYS.chosen);
      render();
      onChange();
    },
  };
}

/** Sessions left on the whole list. */
export function listSessionsLeft(tasks: readonly PomodoroTask[]): number {
  return tasks.reduce((sum, t) => sum + taskSessionsLeft(t), 0);
}
