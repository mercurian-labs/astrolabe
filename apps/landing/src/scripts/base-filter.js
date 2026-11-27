// Client-side pillar and text filtering for the Product Map Base table.

for (const root of document.querySelectorAll("[data-base]")) {
  const pills = [...root.querySelectorAll("[data-base-pillar]")];
  const rows = [...root.querySelectorAll("[data-base-row]")];
  const search = root.querySelector("[data-base-search]");
  const countEl = root.querySelector("[data-base-count]");
  const emptyEl = root.querySelector("[data-base-empty]");
  const resetBtn = root.querySelector("[data-base-reset]");

  let activePillar = "all";

  const applyFilter = () => {
    const query = search instanceof HTMLInputElement ? search.value.trim().toLowerCase() : "";
    let visible = 0;

    for (const row of rows) {
      if (!(row instanceof HTMLElement)) continue;
      const matchesPillar = activePillar === "all" || row.dataset.pillar === activePillar;
      const haystack = row.dataset.search || "";
      const matchesQuery = query.length === 0 || haystack.includes(query);
      const show = matchesPillar && matchesQuery;
      row.hidden = !show;
      if (show) visible += 1;
    }

    if (countEl) {
      countEl.textContent = visible === 1 ? "1 note" : `${visible} notes`;
    }
    if (emptyEl instanceof HTMLElement) {
      emptyEl.hidden = visible > 0;
    }
  };

  for (const pill of pills) {
    pill.addEventListener("click", () => {
      if (!(pill instanceof HTMLButtonElement)) return;
      activePillar = pill.dataset.basePillar || "all";
      for (const other of pills) {
        if (other instanceof HTMLButtonElement) {
          other.setAttribute("aria-pressed", String(other === pill));
        }
      }
      applyFilter();
    });
  }

  if (search instanceof HTMLInputElement) {
    search.addEventListener("input", applyFilter);
  }

  if (resetBtn instanceof HTMLButtonElement) {
    resetBtn.addEventListener("click", () => {
      activePillar = "all";
      if (search instanceof HTMLInputElement) search.value = "";
      for (const pill of pills) {
        if (pill instanceof HTMLButtonElement) {
          pill.setAttribute("aria-pressed", String(pill.dataset.basePillar === "all"));
        }
      }
      applyFilter();
    });
  }
}
