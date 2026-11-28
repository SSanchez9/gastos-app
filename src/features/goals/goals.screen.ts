import type { AppState } from "../../core/types";
import { eurosToCents, formatDate, formatPercent } from "../../shared/format";
import { clearPlannerError, form, input, showPlannerError } from "../../shared/forms";
import { createIcon, createMoney, createStatusPill, el } from "../../shared/ui";
import { addSavingsGoal, contributeToGoal, deleteSavingsGoal } from "./goals.actions";

/** Pinta la pantalla Metas. */
export function renderGoals(state: AppState): void {
  const goalsList = document.getElementById("goals-list");
  const goalsEmpty = document.getElementById("goals-empty");
  const goals = state.data.goals ?? [];
  if (goalsList instanceof HTMLUListElement) {
    goalsList.replaceChildren(
      ...goals.map((goal) => {
        const progress = Math.min(100, (goal.savedCents / goal.targetCents) * 100);
        const item = el("li", "tile");
        const top = el("div", "tile__top");
        const jar = el("div", "jar jar--tile");
        jar.setAttribute("role", "progressbar");
        jar.setAttribute("aria-label", `Progreso de ${goal.name}`);
        jar.setAttribute("aria-valuemin", "0");
        jar.setAttribute("aria-valuemax", "100");
        jar.setAttribute("aria-valuenow", String(Math.round(progress)));
        jar.style.setProperty("--v", `${progress}%`);
        const jarPct = el("span", "jar__pct", formatPercent(Math.round(progress)));
        jarPct.setAttribute("aria-hidden", "true");
        jar.append(el("span", "jar__fill"), jarPct);
        top.append(jar);
        if (goal.savedCents >= goal.targetCents)
          top.append(createStatusPill("ok", "Meta cumplida"));
        const amounts = el("p", "tile__value");
        amounts.append(
          createMoney(goal.savedCents, ""),
          el("span", "tile__of", " de "),
          createMoney(goal.targetCents, "tile__of"),
        );
        const contributions = goal.contributions ?? [];
        const history = el(
          "p",
          "tile__text",
          contributions.length === 0
            ? "Sin aportaciones registradas"
            : `${contributions.length} ${contributions.length === 1 ? "aportación" : "aportaciones"}, la última el ${formatDate(contributions[contributions.length - 1]!.date)}`,
        );
        const controls = el("div", "goal-controls");
        const contribution = el("input", "field__input");
        contribution.inputMode = "decimal";
        contribution.placeholder = "Aportar €";
        contribution.autocomplete = "off";
        contribution.setAttribute("aria-label", `Aportación a ${goal.name}`);
        contribution.dataset["goalContribution"] = goal.id;
        const add = el("button", "button button--small", "Añadir ahorro");
        add.type = "button";
        add.dataset["action"] = "goal-add";
        add.dataset["id"] = goal.id;
        const remove = el("button", "icon-btn icon-btn--danger");
        remove.type = "button";
        remove.setAttribute("aria-label", `Eliminar la meta ${goal.name}`);
        remove.append(createIcon("trash", "icon icon--sm"));
        remove.dataset["action"] = "goal-delete";
        remove.dataset["id"] = goal.id;
        controls.append(contribution, add, remove);
        item.append(top, el("h2", "tile__title", goal.name), amounts, history);
        if (goal.dueDate)
          item.append(
            el("p", "tile__text", `Fecha objetivo: ${formatDate(goal.dueDate)}`),
          );
        item.append(controls);
        return item;
      }),
    );
  }
  if (goalsEmpty) goalsEmpty.hidden = goals.length > 0;
}

/** Conecta el formulario de metas y los botones de cada meta. */
export function mountGoals(): void {
  form("goal-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    clearPlannerError("goal-error");
    const name = input("goal-name")?.value.trim() ?? "";
    const cents = eurosToCents(input("goal-target")?.value ?? "");
    const dueDate = input("goal-date")?.value || null;
    if (!name || cents === null) {
      showPlannerError("goal-error", "Añade un nombre y un importe objetivo válido.");
      return;
    }
    void addSavingsGoal({ name, targetCents: cents, dueDate }).then((result) => {
      if (!result.ok) showPlannerError("goal-error", result.error);
      else form("goal-form")?.reset();
    });
  });

  document.getElementById("goals-list")?.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    if (!button?.dataset["id"]) return;
    const id = button.dataset["id"];
    const action = button.dataset["action"];
    if (action === "goal-delete") {
      if (window.confirm("¿Eliminar esta meta de ahorro?"))
        void deleteSavingsGoal(id).then((result) => {
          if (!result.ok) window.alert(result.error);
        });
    }
    if (action === "goal-add") {
      const contribution = document.querySelector<HTMLInputElement>(
        `[data-goal-contribution="${id}"]`,
      );
      const cents = eurosToCents(contribution?.value ?? "");
      if (cents === null) {
        contribution?.reportValidity();
        contribution?.focus();
        return;
      }
      void contributeToGoal(id, cents).then((result) => {
        if (!result.ok) window.alert(result.error);
        else if (contribution) contribution.value = "";
      });
    }
  });
}
