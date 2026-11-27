// The Product Map base: the views product-map.base defines, the pillar pills, text filtering, and
// the raw .base source in place of the table.

// One predicate per view in product-map.base, keyed by the buttons' data-base-view.
const VIEWS = {
  all: () => true,
  walked: (row) => row.dataset.walked === "true",
  astrolabe: (row) => row.dataset.from === "Astrolabe",
  mobile: (row) => (row.dataset.surfaces || "").split(" ").includes("mobile"),
};

for (const root of document.querySelectorAll("[data-base]")) {
  const pills = [...root.querySelectorAll("[data-base-pillar]")];
  const views = [...root.querySelectorAll("[data-base-view]")];
  const rawButton = root.querySelector("[data-base-raw]");
  const rows = [...root.querySelectorAll("[data-base-row]")];
  const search = root.querySelector("[data-base-search]");
  const countEl = root.querySelector("[data-base-count]");
  const emptyEl = root.querySelector("[data-base-empty]");
  const resetBtn = root.querySelector("[data-base-reset]");
  const table = root.querySelector("[data-base-table]");
  const source = root.querySelector("[data-base-source]");
  const controls = root.querySelector(".pbase__controls");

  let activePillar = "all";
  let activeView = "all";
  let showingRaw = false;

  const press = (buttons, pressed) => {
    for (const button of buttons) button.setAttribute("aria-pressed", String(button === pressed));
  };

  const applyFilter = () => {
    const query = search instanceof HTMLInputElement ? search.value.trim().toLowerCase() : "";
    const inView = VIEWS[activeView] ?? VIEWS.all;
    let visible = 0;

    for (const row of rows) {
      if (!(row instanceof HTMLElement)) continue;
      const show =
        inView(row) &&
        (activePillar === "all" || row.dataset.pillar === activePillar) &&
        (query.length === 0 || (row.dataset.search || "").includes(query));
      row.hidden = !show;
      if (show) visible += 1;
    }

    if (countEl) countEl.textContent = visible === 1 ? "1 note" : `${visible} notes`;
    if (emptyEl instanceof HTMLElement) emptyEl.hidden = showingRaw || visible > 0;
  };

  const setRaw = (raw) => {
    showingRaw = raw;
    if (table instanceof HTMLElement) table.hidden = raw;
    if (controls instanceof HTMLElement) controls.hidden = raw;
    if (source instanceof HTMLElement) source.hidden = !raw;
    rawButton?.setAttribute("aria-pressed", String(raw));
    if (raw) press(views, null);
  };

  for (const view of views) {
    view.addEventListener("click", () => {
      activeView = view.dataset.baseView || "all";
      setRaw(false);
      press(views, view);
      applyFilter();
    });
  }

  rawButton?.addEventListener("click", () => {
    if (showingRaw) {
      setRaw(false);
      press(views, views.find((view) => view.dataset.baseView === activeView) ?? views[0]);
      applyFilter();
    } else {
      setRaw(true);
      applyFilter();
    }
  });

  for (const pill of pills) {
    pill.addEventListener("click", () => {
      activePillar = pill.dataset.basePillar || "all";
      press(pills, pill);
      applyFilter();
    });
  }

  if (search instanceof HTMLInputElement) search.addEventListener("input", applyFilter);

  resetBtn?.addEventListener("click", () => {
    activePillar = "all";
    activeView = "all";
    if (search instanceof HTMLInputElement) search.value = "";
    press(
      pills,
      pills.find((pill) => pill.dataset.basePillar === "all"),
    );
    press(views, views[0]);
    applyFilter();
  });
}
