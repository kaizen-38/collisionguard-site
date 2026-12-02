const chartPlot = document.querySelector(".chart-plot");
const rateFigure = document.querySelector(".rate-figure");
const chartKey = document.querySelector(".chart-key");
const chartControls = document.querySelector(".chart-controls");
const benchmarkData = document.querySelector("#benchmark-data");

const effectTicks = [-30, -15, 0, 15, 30, 45];
const signed = (value) => new Intl.NumberFormat("en", { signDisplay: "exceptZero" })
  .format(value).replace("-", "−");

function node(tag, className, content) {
  const element = document.createElement(tag);
  element.className = className;
  if (content !== undefined) element.textContent = content;
  return element;
}

const models = [...benchmarkData.querySelectorAll("tbody tr")].map((row) => {
  const [, , , effect, interval] = row.cells;
  const bounds = interval.textContent.match(/[+−-]?[\d.]+/g);
  return {
    label: row.querySelector(".model"),
    effect: effect.textContent.trim(),
    estimate: Number.parseFloat(effect.textContent.replace("−", "-")),
    interval: bounds.map((bound) => Number(bound.replace("−", "-"))),
  };
});

const tooltip = node("div", "chart-tooltip");
tooltip.hidden = true;
tooltip.setAttribute("aria-hidden", "true");
document.body.append(tooltip);
let activeTarget;
let pointerTooltip;
let closeTimer;

function closeTooltip() {
  clearTimeout(closeTimer);
  activeTarget?.classList.remove("is-active");
  activeTarget = undefined;
  tooltip.hidden = true;
}

function scheduleClose() {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(closeTooltip, 160);
}

function showTooltip(target, title, lines, event) {
  closeTooltip();
  activeTarget = target;
  pointerTooltip = Boolean(event);
  target.classList.add("is-active");
  tooltip.replaceChildren(node("strong", "", title), ...lines.map((line) => node("div", "", line)));
  tooltip.hidden = false;
  positionTooltip(target, event);
}

function positionTooltip(target, event) {
  const bounds = target.getBoundingClientRect();
  const x = event?.clientX ?? (bounds.left + bounds.right) / 2;
  const above = (event?.clientY ?? bounds.top) - tooltip.offsetHeight - 10;
  const below = (event?.clientY ?? bounds.bottom) + 10;
  const edge = 8;
  const left = Math.min(Math.max(edge, x - tooltip.offsetWidth / 2), document.documentElement.clientWidth - tooltip.offsetWidth - edge);
  const top = above >= edge ? above : Math.max(edge, Math.min(below, window.innerHeight - tooltip.offsetHeight - edge));
  tooltip.style.left = left + "px";
  tooltip.style.top = top + "px";
}

function refreshTooltip() {
  if (!activeTarget) return;
  const bounds = activeTarget.getBoundingClientRect();
  const scrollBounds = activeTarget.closest(".figure-scroll")?.getBoundingClientRect();
  const left = Math.max(0, scrollBounds?.left ?? 0);
  const right = Math.min(document.documentElement.clientWidth, scrollBounds?.right ?? Infinity);
  if (pointerTooltip || bounds.bottom <= 0 || bounds.top >= window.innerHeight ||
      bounds.right <= left || bounds.left >= right) {
    closeTooltip();
  } else {
    positionTooltip(activeTarget);
  }
}

function wireTarget(target, title, lines, index) {
  if (target instanceof HTMLButtonElement) {
    target.type = "button";
    target.dataset.chartValue = index;
    target.setAttribute("aria-label", [title, ...lines].join(". "));
  } else {
    target.setAttribute("aria-hidden", "true");
  }
  target.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") showTooltip(target, title, lines, event);
  });
  target.addEventListener("pointerleave", () => {
    if (document.activeElement !== target && activeTarget === target) scheduleClose();
  });
  target.addEventListener("focus", () => showTooltip(target, title, lines));
  target.addEventListener("blur", () => {
    if (activeTarget === target) scheduleClose();
  });
  target.addEventListener("click", () => showTooltip(target, title, lines));
  return target;
}

function chartKeyboard(group, stops) {
  if (!stops.length) return;
  let current = 0;
  stops.forEach((stop, index) => { stop.tabIndex = index === 0 ? 0 : -1; });
  group.addEventListener("focusin", (event) => {
    if (event.target.dataset.chartValue === undefined) return;
    stops[current].tabIndex = -1;
    current = Number(event.target.dataset.chartValue);
    stops[current].tabIndex = 0;
  });
  group.addEventListener("keydown", (event) => {
    if (event.target.dataset.chartValue === undefined) return;
    const destinations = {
      ArrowRight: current + 1, ArrowDown: current + 1,
      ArrowLeft: current - 1, ArrowUp: current - 1,
      Home: 0, End: stops.length - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    stops[(destinations[event.key] + stops.length) % stops.length].focus();
  });
}

function hotspot(location, title, lines, index, primary) {
  const [x, y, right, bottom] = location;
  const isPoint = location.length === 2;
  const target = wireTarget(node(primary ? "button" : "span", "chart-hit"), title, lines, index);
  target.style.left = 100 * (isPoint ? x : (x + right) / 2) + "%";
  target.style.top = 100 * (isPoint ? y : (y + bottom) / 2) + "%";
  if (!isPoint) {
    target.classList.add("chart-hit-area");
    target.style.width = 100 * (right - x) + "%";
    target.style.height = 100 * (bottom - y) + "%";
  }
  return target;
}

async function enableFigure(container) {
  const response = await fetch(container.dataset.chartData);
  if (!response.ok) return;
  const values = await response.json();
  const image = container.querySelector("img");
  const frame = node("div", "hover-frame");
  image.before(frame);
  frame.append(image);
  const stops = values.map(({title, lines, locations}, index) => {
    const marks = locations.map((location, markIndex) => hotspot(location, title, lines, index, markIndex === 0));
    frame.append(...marks);
    return marks[0];
  });
  chartKeyboard(frame, stops);
  container.removeAttribute("tabindex");
}

tooltip.addEventListener("pointerenter", () => clearTimeout(closeTimer));
tooltip.addEventListener("pointerleave", scheduleClose);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeTooltip();
});
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".chart-hit, .effect-hit, .chart-tooltip")) closeTooltip();
});
window.addEventListener("scroll", refreshTooltip, {capture: true, passive: true});
window.addEventListener("resize", refreshTooltip, {passive: true});
for (const figure of document.querySelectorAll("[data-chart-data]")) {
  enableFigure(figure).catch(() => {
    // The original image remains readable if its interactive data is unavailable.
  });
}

function trackPosition(value, ticks) {
  return 100 * (value - ticks[0]) / (ticks.at(-1) - ticks[0]);
}

function setIntervalPosition(element, bounds, ticks) {
  const [start, end] = bounds.map((value) => trackPosition(value, ticks));
  element.style.setProperty("--interval-start", start + "%");
  element.style.setProperty("--interval-length", (end - start) + "%");
}

function effectKind([lower, upper]) {
  if (lower > 0) return "effect-positive";
  if (upper < 0) return "effect-negative";
  return "effect-uncertain";
}

function benchmarkRow(model, index) {
  const row = node("div", "benchmark-row");
  const kind = effectKind(model.interval);
  const track = node("div", "track " + kind);
  setIntervalPosition(track, model.interval, effectTicks);
  track.style.setProperty("--point-estimate", trackPosition(model.estimate, effectTicks) + "%");
  const point = wireTarget(node("button", "effect-hit"), model.label.querySelector("strong").textContent, [
    "Paired change: " + model.effect,
    "95% interval: " + model.interval.map(signed).join(" to ") + " pp",
  ], index);
  track.append(node("span", "whisker"), node("span", "effect-point"), point);
  row.append(model.label.cloneNode(true), track, node("span", "effect-badge " + kind, model.effect));
  return row;
}

function benchmarkAxis() {
  const axis = node("div", "benchmark-axis");
  const values = node("span", "axis-values");
  for (const value of effectTicks) {
    const tick = node("span", "", signed(value));
    tick.style.setProperty("--tick", trackPosition(value, effectTicks) + "%");
    values.append(tick);
  }
  axis.append(node("span", ""), values, node("span", "axis-label", "Paired effect"));
  return axis;
}

chartPlot.replaceChildren(...models.map(benchmarkRow), benchmarkAxis());
chartKeyboard(chartPlot, [...chartPlot.querySelectorAll(".effect-hit")]);
const effectKey = [
  ["positive", "Increase"], ["negative", "Decrease"], ["uncertain", "Interval crosses zero"],
  ["", "Change in percentage points (pp)"],
];
chartKey.replaceChildren(...effectKey.map(([kind, label]) => {
  const item = node("span", "", label);
  if (kind) item.prepend(node("i", "key-swatch " + kind));
  return item;
}));
chartControls.hidden = false;
document.querySelector("#chart-instructions").hidden = false;
benchmarkData.open = false;

for (const control of chartControls.querySelectorAll("button")) {
  control.addEventListener("click", () => {
    closeTooltip();
    chartControls.querySelector('[aria-pressed="true"]').setAttribute("aria-pressed", "false");
    control.setAttribute("aria-pressed", "true");
    const showRates = control.dataset.chart === "rates";
    rateFigure.hidden = !showRates;
    chartPlot.hidden = showRates;
    chartKey.hidden = showRates;
  });
}

const copyCitation = document.querySelector("#copy-citation");
if (navigator.clipboard) {
  copyCitation.hidden = false;
  copyCitation.addEventListener("click", async () => {
    const status = document.querySelector("#copy-status");
    try {
      await navigator.clipboard.writeText(document.querySelector("#citation").textContent);
      copyCitation.textContent = "Copied";
      status.textContent = "BibTeX copied to the clipboard.";
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("#citation"));
      selection.removeAllRanges();
      selection.addRange(range);
      copyCitation.textContent = "BibTeX selected";
      status.textContent = "BibTeX selected. Use your keyboard to copy it.";
    }
  });
}
