// Astrolabe wikilink index-card popovers, session reading trail, and note view toggle.

const TRAIL_KEY = "astrolabe.trail";
const TRAIL_MAX = 6;
const OPEN_DELAY = 140;
const CLOSE_DELAY = 220;
const MARGIN = 12;

function initPopovers() {
  const dataEl = document.getElementById("wl-data");
  if (!dataEl) return;

  let manifest = null;
  try {
    manifest = JSON.parse(dataEl.textContent || "{}");
  } catch {
    return;
  }
  if (!manifest || typeof manifest !== "object") return;

  const coarseQuery = matchMedia("(hover: none)");
  const narrowQuery = matchMedia("(max-width: 640px)");

  const scrim = document.createElement("div");
  scrim.className = "wl-scrim";
  scrim.setAttribute("aria-hidden", "true");
  scrim.hidden = true;

  const card = document.createElement("aside");
  card.className = "wl-pop";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Concept summary");
  card.hidden = true;

  const head = document.createElement("div");
  head.className = "wl-pop__head";
  const pillarEl = document.createElement("span");
  pillarEl.className = "tag wl-pop__pillar";
  const headEnd = document.createElement("div");
  headEnd.className = "wl-pop__head-end";
  const relEl = document.createElement("span");
  relEl.className = "wl-pop__rel";
  relEl.hidden = true;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "wl-pop__close";
  closeBtn.setAttribute("aria-label", "Close summary");
  closeBtn.textContent = "\u00d7";
  headEnd.append(relEl, closeBtn);
  head.append(pillarEl, headEnd);

  const titleEl = document.createElement("p");
  titleEl.className = "wl-pop__title";

  const summaryEl = document.createElement("p");
  summaryEl.className = "wl-pop__summary";

  const relatedWrap = document.createElement("div");
  relatedWrap.className = "wl-pop__related";
  const relatedLabel = document.createElement("p");
  relatedLabel.className = "tag wl-pop__sub";
  relatedLabel.textContent = "Connected";
  const chipsEl = document.createElement("div");
  chipsEl.className = "wl-pop__chips";
  relatedWrap.append(relatedLabel, chipsEl);

  const foot = document.createElement("div");
  foot.className = "wl-pop__foot";
  const openLink = document.createElement("a");
  openLink.className = "wl-pop__open";
  const openText = document.createElement("span");
  openText.textContent = "Open note";
  const openArrow = document.createElement("span");
  openArrow.setAttribute("aria-hidden", "true");
  openArrow.textContent = "\u2192";
  openLink.append(openText, " ", openArrow);
  foot.append(openLink);

  card.append(head, titleEl, summaryEl, relatedWrap, foot);
  document.body.append(scrim, card);

  let activeTrigger = null;
  let openedBy = null;
  let openTimer = 0;
  let closeTimer = 0;
  let lastInputWasKeyboard = false;
  let lastPointerType = "";

  const clearTimers = () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    openTimer = 0;
    closeTimer = 0;
  };

  const isSheetMode = () =>
    coarseQuery.matches || narrowQuery.matches || lastPointerType === "touch";

  const positionCard = (trigger) => {
    const rect = trigger.getBoundingClientRect();
    const popWidth = card.offsetWidth;
    const popHeight = card.offsetHeight;
    const spaceBelow = innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    let top = rect.bottom + 8;
    if (spaceBelow < popHeight + MARGIN + 8 && spaceAbove > spaceBelow) {
      top = rect.top - popHeight - 8;
    }
    top = Math.max(MARGIN, Math.min(top, innerHeight - popHeight - MARGIN));

    let left = rect.left;
    left = Math.max(MARGIN, Math.min(left, innerWidth - popWidth - MARGIN));

    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  };

  const applyLayout = () => {
    if (card.hidden || !activeTrigger) return;
    const sheet = isSheetMode();
    card.classList.toggle("wl-pop--sheet", sheet);
    scrim.hidden = !(sheet && openedBy === "touch");
    if (sheet) {
      card.style.left = "";
      card.style.top = "";
    } else {
      positionCard(activeTrigger);
    }
  };

  const showCard = (trigger, source) => {
    const slug = trigger.dataset.wl;
    const entry = slug ? manifest[slug] : null;
    if (!entry) return;

    clearTimers();
    if (activeTrigger && activeTrigger !== trigger) {
      activeTrigger.removeAttribute("aria-expanded");
    }
    activeTrigger = trigger;
    openedBy = source;
    trigger.setAttribute("aria-expanded", "true");

    pillarEl.textContent = entry.pillar;
    const rel = trigger.dataset.wlRel;
    if (rel) {
      relEl.textContent = `@${rel}`;
      relEl.hidden = false;
    } else {
      relEl.textContent = "";
      relEl.hidden = true;
    }

    titleEl.textContent = entry.title;
    summaryEl.textContent = entry.summary;
    openLink.href = `/notes/${entry.slug}`;

    chipsEl.textContent = "";
    if (Array.isArray(entry.related) && entry.related.length > 0) {
      for (const item of entry.related) {
        const chip = document.createElement("a");
        chip.className = "wl-pop__chip";
        chip.href = `/notes/${item.slug}`;
        chip.textContent = item.title;
        chipsEl.append(chip);
      }
      relatedWrap.hidden = false;
    } else {
      relatedWrap.hidden = true;
    }

    card.hidden = false;
    applyLayout();
  };

  const hideCard = () => {
    clearTimers();
    if (activeTrigger) {
      activeTrigger.removeAttribute("aria-expanded");
    }
    card.hidden = true;
    scrim.hidden = true;
    card.classList.remove("wl-pop--sheet");
    card.style.left = "";
    card.style.top = "";
    activeTrigger = null;
    openedBy = null;
  };

  const scheduleOpen = (trigger) => {
    clearTimeout(closeTimer);
    closeTimer = 0;
    if (activeTrigger === trigger && !card.hidden) return;
    clearTimeout(openTimer);
    const delay = !card.hidden ? 60 : OPEN_DELAY;
    openTimer = setTimeout(() => showCard(trigger, "hover"), delay);
  };

  const scheduleClose = () => {
    clearTimeout(openTimer);
    openTimer = 0;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(hideCard, CLOSE_DELAY);
  };

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (
        event.key === "Tab" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowDown" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight"
      ) {
        lastInputWasKeyboard = true;
      }
    },
    true,
  );

  document.addEventListener(
    "pointerdown",
    (event) => {
      lastInputWasKeyboard = false;
      lastPointerType = event.pointerType || "";
    },
    true,
  );

  scrim.addEventListener("click", hideCard);

  closeBtn.addEventListener("click", () => {
    const trigger = activeTrigger;
    const restoreFocus = lastInputWasKeyboard && trigger;
    hideCard();
    if (restoreFocus) trigger.focus();
  });

  document.addEventListener("pointerover", (event) => {
    if (coarseQuery.matches || event.pointerType === "touch") return;
    if (event.pointerType) {
      lastPointerType = event.pointerType;
    }
    const target = event.target instanceof Element ? event.target.closest("a.wl") : null;
    if (target instanceof HTMLAnchorElement) {
      scheduleOpen(target);
    }
  });

  document.addEventListener("pointerout", (event) => {
    if (coarseQuery.matches || event.pointerType === "touch") return;
    if (openedBy === "touch") return;
    const target = event.target instanceof Element ? event.target.closest("a.wl") : null;
    if (!target) return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && (target.contains(next) || card.contains(next))) return;
    scheduleClose();
  });

  card.addEventListener("pointerenter", () => {
    clearTimeout(closeTimer);
    closeTimer = 0;
  });

  card.addEventListener("pointerleave", (event) => {
    if (coarseQuery.matches || event.pointerType === "touch") return;
    if (openedBy === "touch") return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && activeTrigger && activeTrigger.contains(next)) return;
    scheduleClose();
  });

  document.addEventListener("focusin", (event) => {
    const target = event.target instanceof Element ? event.target.closest("a.wl") : null;
    if (target instanceof HTMLAnchorElement) {
      if (lastInputWasKeyboard) {
        showCard(target, "focus");
      }
      return;
    }
    if (event.target instanceof Node && card.contains(event.target)) {
      clearTimeout(closeTimer);
      closeTimer = 0;
    }
  });

  document.addEventListener("focusout", (event) => {
    if (card.hidden || openedBy !== "focus") return;
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next && (card.contains(next) || (activeTrigger && activeTrigger.contains(next)))) return;
    if (next instanceof Element && next.closest("a.wl")) return;
    scheduleClose();
  });

  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest("a.wl") : null;
    if (link instanceof HTMLAnchorElement) {
      if (coarseQuery.matches || lastPointerType === "touch") {
        if (activeTrigger !== link || card.hidden) {
          event.preventDefault();
          showCard(link, "touch");
        }
      }
      return;
    }
    if (!card.hidden && event.target instanceof Node && !card.contains(event.target)) {
      hideCard();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || card.hidden) return;
    const returnFocus = activeTrigger && card.contains(document.activeElement);
    const trigger = activeTrigger;
    hideCard();
    if (returnFocus && trigger) trigger.focus();
  });

  addEventListener(
    "scroll",
    () => {
      if (card.hidden || !activeTrigger) return;
      if (card.classList.contains("wl-pop--sheet")) return;
      const rect = activeTrigger.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > innerHeight) {
        hideCard();
      } else {
        positionCard(activeTrigger);
      }
    },
    { passive: true },
  );

  addEventListener("resize", applyLayout);
}

function readTrail() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(TRAIL_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item && typeof item.slug === "string" && typeof item.title === "string",
    );
  } catch {
    return [];
  }
}

function writeTrail(trail) {
  try {
    sessionStorage.setItem(TRAIL_KEY, JSON.stringify(trail));
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

function initReadingTrail() {
  const main = document.querySelector("main[data-note-slug]");
  if (!(main instanceof HTMLElement)) return;

  const slug = main.dataset.noteSlug;
  const title = main.dataset.noteTitle;
  if (!slug || !title) return;

  let trail = readTrail();
  const last = trail[trail.length - 1];
  if (!last || last.slug !== slug) {
    trail.push({ slug, title });
  }
  if (trail.length > TRAIL_MAX) {
    trail = trail.slice(-TRAIL_MAX);
  }
  writeTrail(trail);

  const nav = document.querySelector("[data-note-trail]");
  if (!(nav instanceof HTMLElement)) return;

  const render = (items) => {
    nav.textContent = "";

    const home = document.createElement("a");
    home.href = "/";
    home.textContent = "Home";
    nav.append(home);

    items.forEach((item, index) => {
      const sep = document.createElement("span");
      sep.className = "note__sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "/";
      nav.append(" ", sep, " ");

      if (index === items.length - 1) {
        const current = document.createElement("span");
        current.className = "note__here";
        current.setAttribute("aria-current", "page");
        current.textContent = item.title;
        nav.append(current);
      } else {
        const link = document.createElement("a");
        link.href = `/notes/${item.slug}`;
        link.textContent = item.title;
        nav.append(link);
      }
    });

    if (items.length > 1) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "note__trail-clear";
      clearBtn.textContent = "Clear";
      clearBtn.addEventListener("click", () => {
        const reset = [{ slug, title }];
        writeTrail(reset);
        render(reset);
      });
      nav.append(" ", clearBtn);
    }
  };

  render(trail);
}

function initNoteViewToggle() {
  const buttons = [...document.querySelectorAll("[data-note-mode]")];
  const rendered = document.querySelector("[data-note-rendered]");
  const raw = document.querySelector("[data-note-raw]");
  if (buttons.length === 0 || !(rendered instanceof HTMLElement) || !(raw instanceof HTMLElement)) {
    return;
  }

  const setMode = (mode) => {
    const showRaw = mode === "raw";
    rendered.hidden = showRaw;
    raw.hidden = !showRaw;
    for (const button of buttons) {
      if (button instanceof HTMLButtonElement) {
        button.setAttribute("aria-pressed", String(button.dataset.noteMode === mode));
      }
    }
  };

  for (const button of buttons) {
    button.addEventListener("click", () => {
      if (button instanceof HTMLButtonElement && button.dataset.noteMode) {
        setMode(button.dataset.noteMode);
      }
    });
  }
}

initPopovers();
initReadingTrail();
initNoteViewToggle();
