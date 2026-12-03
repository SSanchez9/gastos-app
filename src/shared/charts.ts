import type { lastSixMonthsSavingsTotals } from "./calc";
import { formatCompactMoney, formatMoney, formatMonth } from "./format";

/**
 * Columnas de lo que sobra cada mes (Análisis y Ahorro). `idPrefix` distingue los
 * tooltips de cada gráfico.
 */
export function renderMonthColumns(
  container: HTMLElement,
  months: ReturnType<typeof lastSixMonthsSavingsTotals>,
  idPrefix: string,
): void {
  const maximum = Math.max(...months.map((item) => Math.abs(item.savedCents ?? 0)), 0);
  const monthLabel = new Intl.DateTimeFormat("es-ES", { month: "short" });

  container.replaceChildren(
    ...months.map((item, index) => {
      const month = new Date(
        Number(item.month.slice(0, 4)),
        Number(item.month.slice(5, 7)) - 1,
        1,
      );
      const isCurrent = index === months.length - 1;
      const column = document.createElement("button");
      column.type = "button";
      column.className = isCurrent
        ? "month-chart__item month-chart__item--current"
        : "month-chart__item";
      // Orden para que las columnas crezcan una tras otra (ver --i en screens.css).
      column.style.setProperty("--i", String(index));
      column.setAttribute("aria-expanded", "false");
      column.setAttribute("aria-haspopup", "tooltip");

      const savedText =
        item.savedCents === null
          ? "Sin sueldo"
          : item.savedCents < 0
            ? `Déficit ${formatMoney(-item.savedCents)}`
            : `Ahorraste ${formatMoney(item.savedCents)}`;
      const tooltipText = `Gastaste ${formatMoney(item.spentCents)} · ${savedText}`;
      column.setAttribute("aria-label", `${formatMonth(item.month)}. ${tooltipText}`);

      const tooltip = document.createElement("span");
      tooltip.className = "month-chart__tooltip";
      tooltip.id = `${idPrefix}-${item.month}`;
      tooltip.setAttribute("role", "tooltip");
      tooltip.textContent = tooltipText;
      column.setAttribute("aria-describedby", tooltip.id);

      const amount = document.createElement("span");
      amount.className = "month-chart__amount";
      amount.setAttribute("aria-hidden", "true");
      amount.textContent =
        item.savedCents === null ? "—" : formatCompactMoney(item.savedCents);

      const track = document.createElement("span");
      track.className = "month-chart__track";
      track.setAttribute("aria-hidden", "true");
      const bar = document.createElement("span");
      bar.className = "month-chart__bar";
      if (item.savedCents === null) {
        bar.classList.add("month-chart__bar--unknown");
      } else if (item.savedCents < 0) {
        bar.classList.add("month-chart__bar--negative");
      }
      const height =
        maximum === 0 || item.savedCents === null
          ? 0
          : (Math.abs(item.savedCents) / maximum) * 100;
      bar.style.height = `${height}%`;
      track.append(bar);

      const label = document.createElement("span");
      label.className = "month-chart__label";
      label.setAttribute("aria-hidden", "true");
      label.textContent = monthLabel.format(month).replace(".", "");

      column.append(amount, track, label, tooltip);
      column.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch") return;
        event.preventDefault();
        const shouldOpen = column.getAttribute("aria-expanded") !== "true";
        closeTooltips();
        column.setAttribute("aria-expanded", String(shouldOpen));
      });
      column.addEventListener("click", (event) => {
        if (event.detail !== 0) return;
        const shouldOpen = column.getAttribute("aria-expanded") !== "true";
        closeTooltips();
        column.setAttribute("aria-expanded", String(shouldOpen));
      });
      return column;
    }),
  );
}

function closeTooltips(): void {
  document.querySelectorAll<HTMLButtonElement>(".month-chart__item").forEach((item) => {
    item.setAttribute("aria-expanded", "false");
  });
}

document.addEventListener("pointerdown", (event) => {
  if (
    event.pointerType === "touch" &&
    event.target instanceof Node &&
    !(event.target instanceof Element && event.target.closest(".month-chart"))
  ) {
    closeTooltips();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeTooltips();
});
