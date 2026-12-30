// azuell 2026
// Communal slide editor

(() => {

  // Sizing
  const SIZE = 22;              // Sticker size as % of slide width
  const SLIDE_RATIO = 16 / 9;

  // Timing
  const WRITE_MS = 60;          // Time live drag sharing
  const HOLD_MS = 90;           // Time to pick rather than swipe 
  const LONG_PRESS_MS = 600;    // Time holding in bank to remove

  // Threshold
  const HOLD_SLOP = 8;          // How far finger move during press in px

  // Page elements
  const canvas = document.getElementById("canvas");
  const overlay = document.getElementById("overlay");
  const banks = document.getElementById("banks");
  const tabsEl = document.getElementById("tabs");
  const nav = document.getElementById("nav");
  const prevBtn = document.getElementById("prev");
  const nextBtn = document.getElementById("next");
  const caption = document.getElementById("caption");

  // State management
  let slides = [];
  let active = 0;             // Current slide
  let selectedId = null;      // Currently selected sticker
  let drag = null;            // Mid drag position
  let lastWrite = 0;          // When dragging 
  let lifted = false;         // Stop bank scrolling mid sticker drag
  let locked = false;         // Slide locking, set from control

  // ----- STICKER BEHAVIOUR -----

  // Stop page scrolling when sticker dragged
  window.addEventListener(
    "touchmove",
    (ev) => {
      if (lifted && ev.cancelable) {
        ev.preventDefault();
      }
    },
    {passive: false}
  )

  // Ensure sticker position on slide
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  // Currently selected sticker outline box
  const selection = document.createElement("div");
  selection.className = "selection";
  selection.hidden = true;
  overlay.append(selection);

  // ----- SLIDE -----

  // Create slide with blank canvas, bank of tabs
  function buildSlide(folder, {title, files, background}) {
    const groups = Array.isArray(files) ? {[title]: files} : files;
    const S = {
      folder,
      title,
      tabNames: Object.keys(groups),
      tab: 0, // Currently open tab
      stickers: Object.values(groups).flatMap((list, tab) =>
        list.map((file) => ({
          id: `${folder}/${file}`,
          src: `stickers/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`,
          tab,
        }))
      ),
      parts: {},
      current: {stickers: {}},
      handle: null,
    };

    S.el = document.createElement("div");
    S.el.className = "slide";
    S.el.id = slideId(folder);
    S.el.hidden = true;
    if (background) {
      S.el.style.backgroundImage = `url("stickers/${encodeURIComponent(folder)}/${encodeURIComponent(background)}")`;
    }
    
    // Grid of stickers for open tab
    S.bankEl = document.createElement("div");
    S.bankEl.hidden = true;
    S.grids = S.tabNames.map((name, t) => {
      const grid = document.createElement("div");
      grid.className = "bank";
      grid.hidden = t !== S.tab;
      S.bankEl.append(grid);
      return grid;
    });

    for (const sticker of S.stickers) {
      // Slot where the thumbnail copies sit
      const slot = document.createElement("div");
      slot.className = "slot";

      // Thumbnail copy in the bank
      const thumb = document.createElement("img");
      thumb.className = "thumb";
      thumb.src = sticker.src;
      thumb.draggable = false;
      thumb.addEventListener("contextmenu", (e) => e.preventDefault());
      thumb.addEventListener("pointerdown", (e) => startBankDrag(e, S, sticker));
    
      slot.append(thumb);
      S.grids[sticker.tab].append(slot);

      // Stuck sticker on the canvas
      const stuck = document.createElement("img");
      stuck.className = "stuck";
      stuck.src = sticker.src;
      stuck.draggable = false;
      stuck.addEventListener("contextmenu", (e) => e.preventDefault());
      stuck.addEventListener("pointerdown", (e) => startMove(e, S, sticker.id));
      stuck.addEventListener("load", () => render(S));
      
      S.parts[sticker.id] = {slot, stuck, thumb};
    }

    canvas.insertBefore(S.el, overlay);
    banks.append(S.bankEl);
    return S;
  }

  // Switch to a different slide
  function showSlide(index) {
    deselect();
    active = clamp(index, 0, slides.length - 1);
    slides.forEach((S, n) => {
      S.el.hidden = n !== active;
      S.bankEl.hidden = n !== active;
    });
    caption.textContent = `${slides[active].title} (${active + 1}/${slides.length})`;
    prevBtn.disabled = active === 0;
    nextBtn.disabled = active === slides.length - 1;
    buildTabs(slides[active]);
    render(slides[active]);
  }

  // Make slide match data
  function render(S) {
    const isActive = S === slides[active];

    // Stickers on the canvas
    for (const sticker of S.stickers) {
      const {slot, stuck} = S.parts[sticker.id];
      const record = recordFor(S, sticker.id);
      const on = Boolean(record && record.on);
      slot.classList.toggle("empty", on); // Fades bank thumbnail copy
      if (on) {
        if (stuck.parentNode !== S.el) {
          S.el.append(stuck);
        }
        placeAt(stuck, record, stuck);
        stuck.style.zIndex = record.z;
      } else {
        stuck.remove();
        if (isActive && selectedId === sticker.id) {
          selectedId = null;
        }
      }
    }

    // Only active slide has selection box
    if (!isActive) {
      return;
    }

    const selectedRecord = selectedId && recordFor(S, selectedId);
    if (selectedRecord && selectedRecord.on) {
      const {stuck} = S.parts[selectedId];
      selection.hidden = false;
      placeAt(selection, selectedRecord, stuck);
      selection.style.aspectRatio = aspectOf(stuck);
    } else {
      selection.hidden = true;
    }

  }

  // Show change instantly
  function write(S, id, record) {
    const next = {...record};
    S.current = {...S.current, stickers: {...S.current.stickers, [id]: next}};
    S.handle.setData((draft) => {
      draft.stickers[id] = {...next};
    });
  }

  slides = Object.entries(SLIDES).map(([folder, slide]) => buildSlide(folder, slide));

  // ----- TAB -----

  // Build one button per tab
  function buildTabs(S){
    const buttons = S.tabNames.map((name, t) => {
      // Tab button
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab";

      // Tab icon
      const iconName = name.toLowerCase().replace(/\s+/g, "");
      const img = document.createElement("img");
      img.className = "tab-icon";
      img.src = "tab-icons/placeholder.png"; //`tab-icons/icon_${encodeURIComponent(iconName)}.png`;
      img.draggable = false;
      img.addEventListener("error", () => img.remove()); // No icon file, show just the name
      btn.append(img);

      // Tab name under the icon
      const label = document.createElement("span");
      label.textContent = name;
      btn.append(label);

      // Open this tab and start its bank from the top
      btn.addEventListener("click", () => {
        showTab(S, t);
        banks.scrollTop = 0;
      });

      return btn;
    });

    // Swap the old slides tab for this one
    tabsEl.replaceChildren(...buttons);

    showTab(S, S.tab);
  }

  // Switch to a different tab
  function showTab(S, index) {
    S.tab = index;

    // Show only the open tabs bank
    S.grids.forEach((grid, t) => {
      const isOpen = t === index;
      grid.hidden = !isOpen;
    });

    // Mark only the open tabs tab as selected
    const buttons = [...tabsEl.children];
    buttons.forEach((btn, t) => {
      const isOpen = t === index;
      btn.classList.toggle("selected", isOpen);
    });
  }

  // ----- STICKER -----

  // Sticker aspect ratio
  function aspectOf(sticker) {
    const loaded = sticker.naturalWidth && sticker.naturalHeight;
    if (loaded) {
      return sticker.naturalWidth / sticker.naturalHeight;
    } else {
      // Not loaded yet, treat as square
      return 1; 
    }
  }

  // Sticker width as % of slide width
  function widthOf(sticker) {
    return Math.min(SIZE, (100 / SLIDE_RATIO) * aspectOf(sticker));
  }

  // Pick up sticker
  function select(S, id) {
    selectedId = id;
  }

  // Let go of sticker
  function deselect() {
    selectedId = null;
  }

  // Share dragged stickers live position
  function flush(force) {
    // Check anything to update
    if (!drag || !drag.dirty) {
      return;
    }

    const now = performance.now();
    
    // Ensure not too soon to update
    if (!force && now - lastWrite < WRITE_MS) {
      return;
    }

    lastWrite = now;
    write(drag.slide, drag.id, drag.record);
    drag.dirty = false;
  }

  // Follow drag event
  function track(startEvent, {move, end}) {
    const pid = startEvent.pointerId;

    const onMove = (e) => {
      if (e.pointerId === pid) {
        move(e);
      }
    };

    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };

    const finish = (e) => {
      if (e.pointerId !== pid) {
        return;
      }
      stop();
      end(e);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);

    return stop;
  }

  // Remove sticker from slide
  function returnToBank(S, id) {
    if (selectedId === id) {
      deselect();
    }
    write(S, id, {on: false});
    render(S);
  }

  // Press sticker in bank
  function startBankDrag(e, S, sticker) {
    if (locked) {
      return;
    }

    if (e.button > 0) {
      return;
    }
    const record = S.current.stickers[sticker.id];
    if (record && record.on) {
      holdThen(e, LONG_PRESS_MS, () => returnToBank(S, sticker.id));
      return;
    }
    if (e.pointerType !== "touch") {
      e.preventDefault();
      liftFromBank(e, e, S, sticker);
      return;
    }
    holdThen(e, HOLD_MS, (latest) => liftFromBank(e, latest, S, sticker));
  }

  // Ensure deliberate hold (not swipe or tap)
  function holdThen(e, ms, action) {
    let latest = e;

    const cancel = () => {
      clearTimeout(timer);
      stop();
    };

    const timer = setTimeout(() => {
      stop();
      action(latest);
    }, ms);

    const stop = track(e, {
      move: (ev) => {
        latest = ev;
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > HOLD_SLOP) {
          cancel();
        }
      },
      end: cancel,
    });
  }

  // Grab sticker from bank to place on slide
  function liftFromBank(startEvent, pos, S, sticker) {
    const {slot} = S.parts[sticker.id];

    // Create ghost sticker to drag around
    const ghost = document.createElement("img");
    ghost.className = "ghost";
    ghost.src = sticker.src;
    ghost.style.width = (S.el.getBoundingClientRect().width * SIZE) / 100 + "px";

    // Place sticker down
    const place = (ev) => {
      ghost.style.left = ev.clientX + "px";
      ghost.style.top = ev.clientY + "px";
    };
    place(pos);
    document.body.append(ghost);
    slot.classList.add("lifted");
    lifted = true;

    track(startEvent, {
      move: place,
      end: (ev) => {
        lifted = false;
        ghost.remove();
        slot.classList.remove("lifted");
        if (ev.type !== "pointerup") {
          return;
        }

        const rect = S.el.getBoundingClientRect();
        const inside = (ev.clientX >= rect.left) && (ev.clientX <= rect.right) && (ev.clientY >= rect.top) && (ev.clientY <= rect.bottom);
        const existing = S.current.stickers[sticker.id];

        // Not placed on slide
        if (!inside || (existing && existing.on)) {
          return;
        }

        // Place in slide
        write(S, sticker.id, {
          on: true,
          x: clamp((ev.clientX - rect.left) / rect.width, 0, 1),
          y: clamp((ev.clientY - rect.top) / rect.height, 0, 1),
          z: topZ(S) + 1,
        });

        if(S === slides[active]) {
          select(S, sticker.id);
        }

        render(S);
      },
    });
  }

  // Handles sticker dragging movement
  function dragSticker(e, S, id, start, record, apply) {
    drag = {slide: S, id, record, dirty: record.z !== start.z};
    render(S);
    track(e, {
      move: (ev) => {
        apply(ev);
        drag.dirty = true;
        render(S);
        flush(false);
      },
      end: () => {
        flush(true);
        drag = null;
        render(S);
      }
    });
  }

  // Press a sticker already on the slide
  function startMove(e, S, id) {
    if (locked) {
      return;
    }

    if (e.button > 0) {
      return;
    }

    // Check its on the slide and select
    const start = S.current.stickers[id];
    if (!start || !start.on) {
      return;
    }
    e.preventDefault();
    select(S, id);

    // Set up outline for drag
    const rect = S.el.getBoundingClientRect();
    const front = topZ(S);
    const record = {...start};
    if (start.z < front) {
      record.z = front + 1;
    }

    dragSticker(e, S, id, start, record, (ev) => {
      record.x = clamp(start.x + (ev.clientX - e.clientX) / rect.width, 0, 1);
      record.y = clamp(start.y + (ev.clientY - e.clientY) / rect.height, 0, 1);
    });
  }

  // Remove outline when pressed elsewhere
  document.addEventListener("pointerdown", (e) => {
    if (!selectedId || e.target.closest(".stuck, .selection")) {
      return;
    }
    deselect();
    render(slides[active]);
  });

  // Return sticker location, including if in motion
  function recordFor(S, id) {
    const dragging = drag && drag.slide === S && drag.id === id;
    if (dragging) {
      return drag.record;
    }
    return S.current.stickers[id];
  }

  // Find top layer
  function topZ(S) {
    let top = 0;
    for (const record of Object.values(S.current.stickers)) {
      if (record && record.on && record.z > top) top = record.z;
    }
    return top;
  }

  // Move element to record
  function placeAt(el, record, stuck) {
    el.style.left = record.x * 100 + "%";
    el.style.top = record.y * 100 + "%";
    el.style.width = widthOf(stuck) + "%";
    el.style.transform = "translate(-50%, -50%)";
  }

  // ----- NAVIGATION ----

  prevBtn.addEventListener("click", () => showSlide(active - 1));
  nextBtn.addEventListener("click", () => showSlide(active + 1));

  for (const btn of [prevBtn, nextBtn]) {
    btn.addEventListener("click", () => {
      btn.classList.remove("flash");
      void btn.offsetWidth;
      btn.classList.add("flash");
    });
    btn.addEventListener("animationend", () => btn.classList.remove("flash"));
  }

  // ----- PLAY HTML -----
  
  import("https://unpkg.com/playhtml@latest").then(async ({playhtml}) => {
    for (const S of slides) {
      S.handle = playhtml.register(S.el, {
        defaultData: {stickers: {}},
        update: ({data}) => {
          S.current = data && data.stickers ? {stickers: data.stickers} : {stickers: {}};
          render(S);
        },
      });
    }

    playhtml.init({room: "play-slides"});
    await playhtml.ready;

    const lock = playhtml.createPageData("lock", {locked: false});
    const applyLock = (data) => {
      locked = data.locked;
      document.body.classList.toggle("locked", locked);
      if (locked) {
        deselect();
        render(slides[active]);
      }
    };
    applyLock(lock.getData());
    lock.onUpdate(applyLock);

    nav.hidden = false;
    tabsEl.hidden = false;
    showSlide(0);
  });

})();