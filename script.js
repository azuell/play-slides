// azuell 2026
// Communal slide editor

(() => {

  //#region SETTINGS --------------------

  // Sizing
  const SIZE = 22;              // Sticker size as % of slide width
  const MIN_SIZE = 15;          // Smallest sticker size
  const SLIDE_RATIO = 16 / 9;

  // Timing
  const WRITE_MS = 60;          // Time live drag sharing
  const HOLD_MS = 90;           // Time to pick rather than swipe 
  const LONG_PRESS_MS = 600;    // Time holding in bank to remove
  const IDLE_MS = 30000;        // Remove sticker lock time (30s)

  // Threshold
  const HOLD_SLOP = 8;          // How far finger move during press in px

  const SETTINGS = "Settings";

  // Sticker control
  const HANDLES = {
    nw: [-1, -1],  n: [0, -1],  ne: [1, -1],
    w:  [-1, 0],                e:  [1, 0],
    sw: [-1, 1],   s: [0, 1],   se: [1, 1],
  };

  //#endregion

  //#region PAGE ELEMENTS --------------------

  const canvas = document.getElementById("canvas");
  const overlay = document.getElementById("overlay");
  const banks = document.getElementById("banks");
  const tabsEl = document.getElementById("tabs");
  const nav = document.getElementById("nav");
  const prevBtn = document.getElementById("prev");
  const nextBtn = document.getElementById("next");
  const caption = document.getElementById("caption");
  const settingsEl = document.getElementById("settings");
  const colourInput = document.getElementById("colour");
  const restartBtn = document.getElementById("restart-tutorial");
  const confirmRestart = document.getElementById("confirm-restart");
  
  // Currently selected sticker outline box
  const selection = document.createElement("div");
  selection.className = "selection";
  selection.hidden = true;
  overlay.append(selection);

  // Resize handles
  for (const [name, [hx, hy]] of Object.entries(HANDLES)) {
    const handle = document.createElement("div");
    handle.className = `handle ${name}`;
    handle.addEventListener("pointerdown", (e) => startResize(e, hx, hy));
    selection.append(handle);
  }

  // Rotate handle
  const rotateHandle = document.createElement("div");
  rotateHandle.className = "handle rotate";
  selection.append(rotateHandle);
  rotateHandle.addEventListener("pointerdown", startRotate);

  //#endregion

  //#region STATE --------------------

  let slides = [];
  let active = 0;             // Current slide
  let selectedId = null;      // Currently selected sticker
  let drag = null;            // Mid drag position
  let lastWrite = 0;          // When dragging 
  let lifted = false;         // Stop bank scrolling mid sticker drag
  let locked = false;         // Slide locking, set from control
  let myColour = "";          // Colour others see when editing sticker
  let idleTimer = null;       // Counts inactivity time to release sticker

  //#endregion

  //#region HELPERS --------------------

  // Ensure sticker position on slide
  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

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

  // Colour inputs 
  function toHex(colour) {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.fillStyle = colour;
    return ctx.fillStyle;
  }

  // Control page lock
  function frozen(S) {
    return locked && !S.local;
  }

  //#endregion

  //#region STICKER RECORDS --------------------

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
      if (record && record.on && record.z > top) {
        top = record.z;
      }
    }
    return top;
  }

  // Move element to record
  function placeAt(el, record, stuck) {
    const w = record.w || widthOf(stuck) / 100;
    const h = record.h || (w * SLIDE_RATIO) / aspectOf(stuck);
    const rot = record.rot || 0;
    el.style.left = record.x * 100 + "%";
    el.style.top = record.y * 100 + "%";
    el.style.width = w * 100 + "%";
    el.style.height = h * 100 + "%";
    el.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
  }

  //#endregion

  //#region SHARING --------------------

  // Show change instantly
  function write(S, id, record) {
    const next = {...record};
    S.current = {...S.current, stickers: {...S.current.stickers, [id]: next}};
    
    // Private slide, stay there
    if (S.local) {
      return;
    }
    
    S.handle.setData((draft) => {
      draft.stickers[id] = {...next};
    });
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

  //#endregion

  //#region SLIDES --------------------

  // Create slide with blank canvas, bank of tabs
  function buildSlide(folder, {title, files, background, tip, tutorial}) {
    const groups = Array.isArray(files) ? {[title]: files} : files;
    const seen = {};
    const S = {
      folder,
      title,
      tip,
      local: Boolean(tutorial),
      tutorial,
      tabNames: [...Object.keys(groups), SETTINGS],
      tab: 0, // Currently open tab
      stickers: Object.values(groups).flatMap((list, tab) =>
        list.map((file) => {
          seen[file] = (seen[file] || 0) + 1;
          const copy = seen[file] > 1 ? `#${seen[file]}` : "";
          return {
            id: `${folder}/${file}${copy}`,
            src: `stickers/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`,
            tab,
          };
        })
      ),
      parts: {},
      current: {stickers: {}},
      handle: null,
      everyone: [],
      lockBoxes: {},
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
    S.grids = Object.keys(groups).map((name, t) => {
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
    Clippy.slide(slides[active]);

    // Tutorial doesn't show slide count
    const S = slides[active];
    if (S.tutorial) {
      caption.textContent = S.title;
    } else {
      const numbered = slides.filter((slide) => !slide.tutorial);
      caption.textContent = `${S.title} (${numbered.indexOf(S) + 1}/${numbered.length})`;
    }

    updateNav();
    slides[active].tab = 0;
    banks.scrollTop = 0;
    buildTabs(slides[active]);
    slides.forEach((S) => render(S));
  }

  // Make slide match data
  function render(S) {
    const isActive = S === slides[active];

    // Two people selected same sticker
    if (isActive && selectedId) {
      const other = editorOf(S, selectedId);
      const me = S.everyone.find((person) => person.isMe);
      if (other && me && other.pid < me.pid) {
        drag = null;
        deselect();
      }
    }

    // Stickers on the canvas
    for (const sticker of S.stickers) {
      const {slot, stuck} = S.parts[sticker.id];
      const record = recordFor(S, sticker.id);
      const on = Boolean(record && record.on);

      // Outline stickers others are using
      const editor = on ? editorOf(S, sticker.id) : undefined;
      stuck.classList.toggle("taken", Boolean(editor));

      let box = S.lockBoxes[sticker.id];
      if (editor && isActive) {
        if (!box) {
          box = document.createElement("div");
          box.className = "lockbox";
          S.el.append(box);
          S.lockBoxes[sticker.id] = box;
        }
        box.hidden = false;
        box.style.setProperty("--editor", editor.presence.colour || editor.color);
        placeAt(box, record, stuck);
        box.style.zIndex = record.z * 2 + 1;
      } else if (box) {
        box.hidden = true;
      }

      slot.classList.toggle("empty", on); // Fades bank thumbnail copy
      if (on) {
        if (stuck.parentNode !== S.el) {
          S.el.append(stuck);
        }
        placeAt(stuck, record, stuck);
        stuck.style.zIndex = record.z * 2;
      } else {
        stuck.remove();
        if (isActive && selectedId === sticker.id) {
          deselect();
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
    } else {
      selection.hidden = true;
    }

  }

  //#endregion

  //#region TABS --------------------

  // Build one button per tab
  function buildTabs(S) {
    const buttons = S.tabNames.map((name, t) => {
      // Tab button
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab";

      // Tab icon
      // const iconName = name.toLowerCase().replace(/\s+/g, "");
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

    // Always have settings
    settingsEl.hidden = S.tabNames[index] !== SETTINGS;
    if (S.tabNames[index] === SETTINGS) {
      done("settings");
    }

    // Mark only the open tabs tab as selected
    const buttons = [...tabsEl.children];
    buttons.forEach((btn, t) => {
      const isOpen = t === index;
      btn.classList.toggle("selected", isOpen);
    });
  }

  //#endregion

  //#region MULTIPLAYER CLAIMS --------------------

  // Whos editing a sticker
  function editorOf(S, id) {
    return S.everyone.find((person) => !person.isMe && person.presence && person.presence.sticker === id);
  }

  // Pick up sticker
  function select(S, id) {
    if (editorOf(S, id)) {
      return false;
    }
    selectedId = id;
    if (S.handle) {
      S.handle.setMyPresence({sticker: id, colour: myColour});
    }
    stillHere();
    return true;
  }

  // Let go of sticker
  function deselect() {
    clearTimeout(idleTimer);
    selectedId = null;
    const S = slides[active];
    if (S.handle) {
      S.handle.setMyPresence({sticker: null, colour: myColour});
    }
  }

  // Restart let go counter
  function stillHere() {
    clearTimeout(idleTimer);
    if (!selectedId) {
      return;
    }

    idleTimer = setTimeout(() => {
      deselect();
      render(slides[active]);
    }, IDLE_MS);
  }

  //#endregion

  //#region TRACKING --------------------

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

  //#endregion

  //#region BANK --------------------

  // Press sticker in bank
  function startBankDrag(e, S, sticker) {
    if (frozen(S)) {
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

  // Grab sticker from bank to place on slide
  function liftFromBank(startEvent, pos, S, sticker) {
    const {slot, thumb} = S.parts[sticker.id];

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
        const w = widthOf(thumb) / 100;
        write(S, sticker.id, {
          on: true,
          x: clamp((ev.clientX - rect.left) / rect.width, 0, 1),
          y: clamp((ev.clientY - rect.top) / rect.height, 0, 1),
          z: topZ(S) + 1,
          w,
          h: (w * SLIDE_RATIO) / aspectOf(thumb),
          rot: 0,
        });
        done("place");

        if (S === slides[active]) {
          select(S, sticker.id);
        }

        render(S);
      },
    });
  }

  // Remove sticker from slide
  function returnToBank(S, id) {
    if (editorOf(S, id)) {
      return;
    }

    if (selectedId === id) {
      deselect();
    }

    write(S, id, {on: false});
    done("remove");
    render(S);
  }

  //#endregion

  //#region STICKER EDITING --------------------

  // Handles sticker dragging movement
  function dragSticker(e, S, id, start, record, apply) {
    drag = {slide: S, id, record, dirty: record.z !== start.z};
    render(S);
    track(e, {
      move: (ev) => {
        if (!drag) {
          return;
        }
        apply(ev);
        drag.dirty = true;
        render(S);
        flush(false);
      },
      end: () => {
        flush(true);
        drag = null;
        render(S);
        if (record.w !== start.w || record.h !== start.h) {
          done("resize");
        }
        if (record.rot !== start.rot) {
          done("rotate");
        }
      }
    });
  }

  // Press a sticker already on the slide
  function startMove(e, S, id) {
    if (frozen(S)) {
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

    // Check no one else editing it
    if (!select(S, id)) {
      return;
    }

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

  // Rotate selected sticker
  function startRotate(e) {
    if (frozen(slides[active]) || e.button > 0 || !selectedId) {
      return;
    }

    const S = slides[active];
    const id = selectedId;
    const start = S.current.stickers[id];
    if (!start || !start.on) {
      return;
    }
    e.preventDefault();

    // Sticker centre
    const rect = S.el.getBoundingClientRect();
    const cx = rect.left + start.x * rect.width;
    const cy = rect.top + start.y * rect.height;

    // Angle from centre to handle
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
    const record = {...start};

    dragSticker(e, S, id, start, record, (ev) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      record.rot = (start.rot || 0) + ((a - a0) * 180) / Math.PI;
    });
  }

  // Resize selected sticker
  function startResize(e, hx, hy) {
    if (frozen(slides[active]) || e.button > 0 || !selectedId) {
      return;
    }

    const S = slides[active];
    const id = selectedId;
    const start = S.current.stickers[id];
    if (!start || !start.on) {
      return;
    }
    e.preventDefault();

    const {stuck} = S.parts[id];
    const rect = S.el.getBoundingClientRect();

    // Pointer limits
    const minX = Math.min(rect.left, e.clientX);
    const maxX = Math.max(rect.right, e.clientX);
    const minY = Math.min(rect.top, e.clientY);
    const maxY = Math.max(rect.bottom, e.clientY);

    // Starting size
    const w0 = (start.w || widthOf(stuck) / 100) * rect.width;
    const h0 = (start.h || (start.w || widthOf(stuck) / 100) * SLIDE_RATIO / aspectOf(stuck)) * rect.height;

    const rad = ((start.rot || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toScreen = (u, v) => [u * cos - v * sin, u * sin + v * cos];

    // Fixed point opposite
    const [ox, oy] = toScreen((-hx * w0) / 2, (-hy * h0) / 2);
    const ax = rect.left + start.x * rect.width + ox;
    const ay = rect.top + start.y * rect.height + oy;

    const record = {...start};

    dragSticker(e, S, id, start, record, (ev) => {
      // Keep pointer within slide
      const px = clamp(ev.clientX, minX, maxX);
      const py = clamp(ev.clientY, minY, maxY);

      const dx = px - ax;
      const dy = py - ay;

      const du = dx * cos + dy * sin;
      const dv = dy * cos - dx * sin;

      let w = w0;
      let h = h0;
      if (hx && hy) {
        const grow = (hx * du * w0 + hy * dv * h0) / (w0 * w0 + h0 * h0);
        const s = Math.max(MIN_SIZE / Math.min(w0, h0), grow);
        w = w0 * s;
        h = h0 * s;
      } else if (hx) {
        w = Math.max(MIN_SIZE, hx * du);
      } else {
        h = Math.max(MIN_SIZE, hy * dv);
      }

      const [cx, cy] = toScreen((hx * w) / 2, (hy * h) / 2);
      record.x = clamp((ax + cx - rect.left) / rect.width, 0, 1);
      record.y = clamp((ay + cy - rect.top) / rect.height, 0, 1);
      record.w = w / rect.width;
      record.h = h / rect.height;
    });
  }

  //#endregion

  //#region TUTORIAL --------------------

  // Tell Clippy something was done
  function done(task) {
    Clippy.did(task);
    updateNav();
  }

  // Navigation, tutorial completion dependant
  function updateNav() {
    prevBtn.disabled = active === 0;
    nextBtn.disabled = active === slides.length - 1 || Clippy.waiting();
  }

  // Restart tutorial
  function restartTutorial() {
    const index = slides.findIndex((S) => S.tutorial);
    if (index === -1) {
      return;
    }
    slides[index].current = {stickers: {}};
    Clippy.restart();
    showSlide(index);
  }

  //#endregion

  //#region PLAY HTML --------------------

  // Connect each slide to shared data
  function registerSlides(playhtml) {
    for (const S of slides) {
      // Private slide, don't share
      if (S.local) {
        continue;
      }

      S.handle = playhtml.register(S.el, {
        defaultData: {stickers: {}},
        defaultPresence: {sticker: null, colour: null},
        update: ({data, everyone}) => {
          S.current = data && data.stickers ? {stickers: data.stickers} : {stickers: {}};
          S.everyone = everyone || [];
          render(S);
        },
      });
    }
  }

  // Player colours
  function setupColour(playhtml) {
    myColour = toHex(playhtml.people.me.color);
    colourInput.value = myColour;

    colourInput.addEventListener("change", () => {
      myColour = colourInput.value;
      playhtml.people.me.color = myColour;

      // Already editing something
      const S = slides[active];
      if (selectedId && S.handle) {
        S.handle.setMyPresence({sticker: selectedId, colour: myColour});
      }
      done("colour");
    });
  }

  // Control page lock
  function setupLock(playhtml) {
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
  }

  //#endregion

  //#region PAGE EVENTS --------------------

  // Stop page scrolling when sticker dragged
  window.addEventListener(
    "touchmove",
    (ev) => {
      if (lifted && ev.cancelable) {
        ev.preventDefault();
      }
    },
    {passive: false}
  );

  // Restart open confirm menu
  restartBtn.addEventListener("click", () => {
    confirmRestart.returnValue = "";
    confirmRestart.showModal();
  });

  // Confirmed restart
  confirmRestart.addEventListener("close", () => {
    if (confirmRestart.returnValue === "ok") {
      restartTutorial();
    }
  })

  // Remove outline when pressed elsewhere
  document.addEventListener("pointerdown", (e) => {
    if (!selectedId || e.target.closest(".stuck, .selection")) {
      return;
    }
    deselect();
    render(slides[active]);
  });

  // Movement keeps sticker claim
  window.addEventListener("pointerdown", stillHere);
  window.addEventListener("pointermove", stillHere);

  // Page hidden or shown, lose sticker claim
  document.addEventListener("visibilitychange", () => {
    deselect();
    render(slides[active]);
  });

  // Connection restored, lose sticker claim
  window.addEventListener("online", () => {
    deselect();
    render(slides[active]);
  });

  //#endregion

  //#region NAVIGATION --------------------

  prevBtn.addEventListener("click", () => showSlide(active - 1));
  nextBtn.addEventListener("click", () => showSlide(active + 1));

  // Gold while pressed, from finger or mouse down until it lifts
  for (const btn of [prevBtn, nextBtn]) {
    btn.addEventListener("pointerdown", () => btn.classList.add("pressed"));
  }
  const unpress = () => {
    prevBtn.classList.remove("pressed");
    nextBtn.classList.remove("pressed");
  };
  window.addEventListener("pointerup", unpress);
  window.addEventListener("pointercancel", unpress);

  //#endregion

  //#region START --------------------

  slides = Object.entries(SLIDES).map(([folder, slide]) => buildSlide(folder, slide));

  import("https://unpkg.com/playhtml@latest").then(async ({playhtml}) => {
    registerSlides(playhtml);
    playhtml.init({room: "play-slides"});
    await playhtml.ready;

    setupColour(playhtml);
    setupLock(playhtml);

    Clippy.show();
    nav.hidden = false;
    tabsEl.hidden = false;
    showSlide(0);
  });

  //#endregion

})();