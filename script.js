// Communal slide editor by azuell, shared and saved for everyone with playhtml
// Drag stickers from the bank onto a slide, then move, resize, rotate or return them
// r1.20261205

(() => {
  // Desktop layout: a real mouse, or an iPad that was asked for the desktop site (it then reports itself as a Mac but still has a touch screen)
  const wantsDesktop =
    window.matchMedia("(hover: hover) and (pointer: fine)").matches ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  document.documentElement.classList.toggle("desktop", wantsDesktop);
  // Sizing
  const BASE = 22;             // Default sticker size, % of slide width so it scales on any screen
  const MIN_SCALE = 0.25;      // Stop stickers shrinking too small to grab
  const SLIDE_RATIO = 16 / 9;  // Must match the slide shape in style.css so stickers can be capped to fit
  const MIN_EDGE = 70;         // Side handles hide on stickers smaller than this (px) so neighbouring handles don't overlap
  const ROTATE_GAP = 26;       // Rotate handle's usual distance from the sticker's top edge (px)
  const ROTATE_MIN_GAP = 14;   // Closest it can pull in to the edge, just clear of the top side handle
  const TOP_MARGIN = 8;        // Rotate handle's centre stays at least this far (px) from the top of the screen while there is room

  // Timing and thresholds
  const WRITE_MS = 60;         // Others see a drag live without flooding the network
  const HOLD_MS = 90;          // Short pause on touch so a swipe scrolls the bank instead of picking up
  const HOLD_SLOP = 8;         // Finger wobble still counts as a hold, more counts as a swipe
  const LONG_PRESS_MS = 600;   // Long enough that a stray touch can't take a sticker off the slide

  // Order of the bank tabs. Not all are built yet; when one is added to a slide it takes its place here, whatever order it is listed in
  const TAB_ORDER = ["Text", "Picture", "Clip Art", "Shapes", "Chart", "Table"];

  // The shape gallery, the same on every slide that has a Shapes tab (each slide folder holds its own copy of the files)
  const SHAPES = [
    "circle.svg", "ellipse.svg", "ring.svg", "half-circle.svg", "quarter-circle.svg", "rectangle.svg", "rounded-rectangle.svg", "square.svg", "rounded-square.svg", "snip-single.svg", "snip-same-side.svg", "snip-diagonal.svg", "triangle.svg", "right-triangle.svg", "parallelogram.svg", "trapezoid.svg", "diamond.svg", "kite.svg", "pentagon.svg", "hexagon.svg",
  ];

  // To add images: put the file in stickers/<slide>/ and add its name to that slide's files
  // files is a list, or { "Tab name": [files] } for tabs. A tab named Table, Picture, Clip Art, Shapes, SmartArt, Chart or WordArt gets its icon from tab-icons/
  // tip is what Clippy says, title shows under the slide, background is an optional image from the same folder
  // Stickers are saved by folder and filename: moving a file between tabs keeps it, renaming sends it back to the bank
  // Each saved sticker has on, x, y (0-1 of the slide), scale, stretch (only after a side handle is pulled), rot and z (layer)
  const SLIDES = {
    "slide-1": {
      title: "Intro",
      background: "background.jpg",
      tip: "Welcome! Blah blah balh",
      files: {
        "Shapes": SHAPES,
        "Picture": [],
      },
    },
    "slide-2": {
      title: "Cats",
      tip: "tCat slides",
      files: {
        "Picture": ["Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg"],
      },
    },
    "slide-3": {
      title: "THird",
      tip: "Mmmmmmbg tetrissss",
      files: {
        "Chart": [
          "bar-chart.png", "pie-chart.png", "scatter-plot.png", "line-chart.png", "area-chart.png", "doughnut-chart.png",
          "horizontal-bar-chart.png", "stacked-column-chart.png",
        ],
        "Picture": [],
      },
    },
    // Blank slides: nothing in the bank, ready to be filled in later
    "slide-4": { title: "Slide 4", files: { "Picture": [], "Shapes": SHAPES } },
    "slide-5": { title: "Slide 5", files: { "Picture": [], "Shapes": SHAPES } },
    "slide-6": { title: "Slide 6", files: { "Picture": [], "Shapes": SHAPES } },
    "slide-7": { title: "Slide 7", files: { "Picture": [], "Shapes": SHAPES } },
    "slide-8": { title: "Slide 8", files: { "Picture": [], "Shapes": SHAPES } },
  };

  // Page elements the script controls
  const stage = document.getElementById("stage");
  const overlay = document.getElementById("overlay");
  const banks = document.getElementById("banks");
  const tabsEl = document.getElementById("tabs");
  const clippy = document.getElementById("clippy");
  const speech = document.getElementById("speech");
  const nav = document.getElementById("nav");
  const prevBtn = document.getElementById("prev");
  const nextBtn = document.getElementById("next");
  const lockBtn = document.getElementById("lock");
  const presentBtn = document.getElementById("present");
  const presentCurrentBtn = document.getElementById("present-current");
  const resetBtn = document.getElementById("reset");
  const sidebar = document.getElementById("sidebar");
  const caption = document.getElementById("caption");

  // State
  let slides = [];        // Each slide with its elements and live data
  let active = 0;         // Slide this person is on, not shared so everyone browses on their own
  let selectedId = null;  // Sticker currently outlined, only on this device
  let drag = null;        // Values mid-drag so the sticker follows the finger before the sync catches up
  let lastWrite = 0;      // Spaces out writes while dragging
  let lifted = false;     // On while a bank sticker is carried so the page doesn't scroll under the finger
  let myColor = "";       // Outline colour others see on the sticker this person has selected
  let frozen = false;     // Shared by everyone: while on, nothing can be selected, moved, added or removed
  let presenting = false; // This window is showing the slide full screen, which can't be edited either
  const readOnly = () => frozen || presenting;
  let lockHandle = null;  // The shared data behind the lock button

  // Who this page is, so a sticker's lock can be told apart from someone else's
  const ME = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)) + "";
  const LOCK_BEAT_MS = 4000;    // How often the person editing a sticker re-announces they still have it
  const LOCK_STALE_MS = 15000;  // A lock nobody has refreshed for this long is dropped, so closing the tab can't lock a sticker forever

  // Stop the page scrolling under the finger while a sticker is carried
  window.addEventListener(
    "touchmove",
    (ev) => {
      if (lifted && ev.cancelable) ev.preventDefault();
    },
    { passive: false }
  );

  // Stop sticker position leaving the slide
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  // Delete icon
  const icon = (path) =>
    `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

  // PowerPoint 2010's standard colours, then black and white to finish the square
  const SWATCHES = [
    "#c00000", "#ff0000", "#ffc000", "#ffff00", "#92d050", "#00b050",
    "#00b0f0", "#0070c0", "#002060", "#7030a0", "#000000", "#ffffff",
  ];
  const isSvg = (def) => /\.svg$/i.test(def.src);
  const validColor = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c); // Shared data, so only accept what we would have written


  // Shapes are single-colour, so a colour is applied by filling the shape's outline with it
  // A filter does this on the page itself, so it works even when the page is opened straight from disk
  const SVG_NS = "http://www.w3.org/2000/svg";
  const filterDefs = document.createElementNS(SVG_NS, "svg");
  filterDefs.setAttribute("width", "0");
  filterDefs.setAttribute("height", "0");
  filterDefs.style.position = "absolute";
  filterDefs.setAttribute("aria-hidden", "true");
  document.body.append(filterDefs);

  // Colour an image, or put it back to its own colours with null
  function applyColor(el, color) {
    const tint = validColor(color) ? color.toLowerCase() : "";
    if ((el.dataset.tint || "") === tint) return; // Already this colour, render runs often and there are a lot of shapes
    el.dataset.tint = tint;
    if (!tint) {
      el.style.filter = "";
      return;
    }
    const id = "tint-" + color.slice(1).toLowerCase();
    if (!filterDefs.querySelector("#" + id)) {
      const f = document.createElementNS(SVG_NS, "filter");
      f.id = id;
      f.setAttribute("color-interpolation-filters", "sRGB"); // Keeps the colour exactly as picked
      const flood = document.createElementNS(SVG_NS, "feFlood");
      flood.setAttribute("flood-color", color);
      const clip = document.createElementNS(SVG_NS, "feComposite");
      clip.setAttribute("in2", "SourceGraphic");
      clip.setAttribute("operator", "in"); // Colour only where the shape is
      f.append(flood, clip);
      filterDefs.append(f);
    }
    el.style.filter = `url(#${id})`;
  }

  // Small colour window that opens from a bank shape, the colour chosen is used when the shape is placed
  const picker = document.createElement("div");
  picker.className = "picker";
  picker.hidden = true;
  picker.setAttribute("role", "dialog");
  picker.setAttribute("aria-label", "Shape colour");
  const swatchBtns = SWATCHES.map((color) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = color;
    btn.dataset.color = color;
    btn.setAttribute("aria-label", color);
    btn.addEventListener("click", () => chooseColor(color)); // Stays open so another colour can be tried
    return btn;
  });
  picker.append(...swatchBtns);
  document.body.append(picker);
  let pickerFor = null; // { S, def } the shape the window is open for

  function chooseColor(color) {
    if (!pickerFor) return;
    const { def, S } = pickerFor;
    // Shared with the slide's data, so everyone's bank thumbnail and the shape on the slide change together
    S.current = { ...S.current, colors: { ...S.current.colors, [def.id]: color } };
    S.handle.setData((draft) => {
      if (draft.colors) draft.colors[def.id] = color;
      else draft.colors = { [def.id]: color }; // First colour on this slide, a whole object because a key added to one just made may not be shared
    });
    render(S);
    swatchBtns.forEach((b) => b.classList.toggle("on", b.dataset.color === color));
  }

  function openPicker(S, def) {
    pickerFor = { S, def };
    const color = S.current.colors[def.id] || "";
    swatchBtns.forEach((b) => b.classList.toggle("on", b.dataset.color === color));
    picker.hidden = false;
    // Beside the shape, on its right unless that runs off the screen, level with its middle
    const t = S.parts[def.id].thumb.getBoundingClientRect();
    const w = picker.offsetWidth;
    const h = picker.offsetHeight;
    const right = t.right + 6;
    picker.style.left = (right + w > window.innerWidth - 4 ? Math.max(4, t.left - w - 6) : right) + "px";
    picker.style.top = clamp(t.top + t.height / 2 - h / 2, 4, window.innerHeight - h - 4) + "px";
  }

  function closePicker() {
    picker.hidden = true;
    pickerFor = null;
  }

  // Close when pressing anywhere else, scrolling the bank or pressing Escape
  document.addEventListener("pointerdown", (e) => {
    if (!picker.hidden && !picker.contains(e.target)) closePicker();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePicker();
  });
  banks.addEventListener("scroll", closePicker);

  // Outline and handles showing which sticker is selected, one box moved to whichever is picked
  const selection = document.createElement("div");
  selection.className = "selection";
  selection.hidden = true;
  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "handle remove";
  removeBtn.setAttribute("aria-label", "Return to bank");
  removeBtn.innerHTML = icon(`<path d="M3 3l8 8M11 3l-8 8"/>`);

  // Which way each resize handle pulls across and down: -1 is left or up, 1 is right or down, 0 leaves that direction alone
  // No top-left handle, the remove button sits on that corner
  const RESIZE_HANDLES = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0], ne: [1, -1], se: [1, 1], sw: [-1, 1] };
  const resizeBtns = Object.entries(RESIZE_HANDLES).map(([name, [hx, hy]]) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `handle ${name}`;
    btn.setAttribute("aria-label", "Resize");
    btn.addEventListener("pointerdown", (e) => startResize(e, hx, hy));
    return btn;
  });
  const rotateBtn = document.createElement("button");
  rotateBtn.type = "button";
  rotateBtn.className = "handle rotate";
  rotateBtn.setAttribute("aria-label", "Rotate");
  rotateBtn.addEventListener("pointerdown", startRotate);
  selection.append(...resizeBtns, rotateBtn, removeBtn); // Remove last so it wins where handles overlap
  overlay.append(selection);

  // Give each slide its own canvas, bank and shared data so slides don't affect each other
  function buildSlide(folder, { title, files, background, tip = "Need a hand? Drag a sticker onto the slide!" }) {
    // Tabs always run in TAB_ORDER whatever order they are listed in, any other name goes after them
    const rank = (name) => (TAB_ORDER.includes(name) ? TAB_ORDER.indexOf(name) : TAB_ORDER.length);
    const groups = Array.isArray(files)
      ? { [title]: files }
      : Object.fromEntries(Object.entries(files).sort(([a], [b]) => rank(a) - rank(b)));
    const S = {
      folder,
      title,
      tip,
      tabNames: Object.keys(groups),
      tab: 0, // Tab this person has open on this slide, not shared
      stickers: Object.values(groups).flatMap((list, tab) =>
        list.map((file) => ({
          id: `${folder}/${file}`, // Saved against folder plus filename, so renaming a file sends it back to the bank
          src: `stickers/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`,
          label: file.replace(/\.[^.]+$/, ""),
          tab,
        }))
      ),
      parts: {},
      current: { stickers: {}, locks: {}, colors: {} },
      handle: null,
      lockBoxes: {}, // Outline boxes shown over stickers someone else is editing
      seen: {},      // When this device last saw each lock change, used to spot locks left behind
    };

    S.el = document.createElement("div");
    S.el.className = "slide";
    S.el.id = "slide-" + folder.replace(/[^\w-]/g, "_"); // Unique id, playhtml uses it to sync this slide
    S.el.hidden = true;
    if (background) {
      S.el.style.backgroundImage = `url("stickers/${encodeURIComponent(folder)}/${encodeURIComponent(background)}")`;
    }

    // A small live copy of the slide for the list down the left on desktop, redrawn with it in render()
    S.thumbEl = document.createElement("div");
    S.thumbEl.className = "slide-thumb";
    S.thumbEl.style.backgroundImage = S.el.style.backgroundImage;
    S.thumbPieces = {};

    // One grid of slots per tab inside the slide's bank, only the open tab's grid shows
    S.bankEl = document.createElement("div");
    S.bankEl.hidden = true;
    S.grids = S.tabNames.map((name, t) => {
      const grid = document.createElement("div");
      grid.className = "bank";
      grid.hidden = t !== S.tab;
      S.bankEl.append(grid);
      return grid;
    });

    for (const def of S.stickers) {
      // Thumb: thumbnail copy in the bank that gets picked up
      const slot = document.createElement("div");
      slot.className = "slot";
      const thumb = document.createElement("img");
      thumb.className = "thumb";
      thumb.src = def.src;
      thumb.alt = def.label;
      thumb.draggable = false;
      thumb.addEventListener("contextmenu", (e) => e.preventDefault()); // Stops the phone's image menu popping up on a long press
      thumb.addEventListener("pointerdown", (e) => startBankDrag(e, S, def));
      slot.append(thumb);
      S.grids[def.tab].append(slot);

      // Piece: image copy on the slide
      const piece = document.createElement("img");
      piece.className = "piece";
      piece.src = def.src;
      piece.alt = def.label;
      piece.draggable = false;
      piece.addEventListener("pointerdown", (e) => startMove(e, S, def.id));
      piece.addEventListener("load", () => render(S)); // Redraw once the real size is known so the selection box fits

      S.parts[def.id] = { slot, piece, thumb };
    }

    stage.insertBefore(S.el, overlay);
    banks.append(S.bankEl);
    return S;
  }

  // Switch slide, clearing the selection
  function show(index) {
    closePicker();
    deselect(); // Before the slide changes, so the lock on the old slide is let go
    active = clamp(index, 0, slides.length - 1);
    slides.forEach((S, n) => {
      S.el.hidden = n !== active;
      S.bankEl.hidden = n !== active;
    });
    caption.textContent = `${slides[active].title} (${active + 1}/${slides.length})`;
    speech.textContent = slides[active].tip;
    prevBtn.disabled = active === 0;
    nextBtn.disabled = active === slides.length - 1;
    buildTabs(slides[active]);
    // The slide list on desktop outlines the open slide and keeps it in view
    slides.forEach((S, n) => {
      if (n === active) S.item.setAttribute("aria-current", "true");
      else S.item.removeAttribute("aria-current");
    });
    slides[active].item.scrollIntoView({ block: "nearest" });
    // Every slide is drawn again so the one just left hides its outlines on other people's stickers, they share one overlay
    slides.forEach((S) => render(S));
  }

  // Tab buttons for the slide's bank, in the order they are listed in SLIDES
  function buildTabs(S) {
    tabsEl.replaceChildren(
      ...S.tabNames.map((name, t) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tab";
        btn.setAttribute("role", "tab");
        // The icon is found from the tab's name, "Clip Art" shows tab-icons/icon_clipart.png
        const img = document.createElement("img");
        img.className = "tab-icon";
        img.src = `tab-icons/icon_${encodeURIComponent(name.toLowerCase().replace(/\s+/g, ""))}.png`;
        img.alt = ""; // The tab's name beside it already says what it is
        img.draggable = false;
        img.addEventListener("error", () => img.remove()); // A tab with no matching icon is just text
        btn.append(img);
        const label = document.createElement("span");
        label.textContent = name;
        btn.append(label);
        btn.addEventListener("click", () => {
          showTab(S, t);
          banks.scrollTop = 0; // New tab starts from its first sticker
        });
        return btn;
      })
    );
    showTab(S, S.tab);
  }

  // Open one tab of a slide's bank
  function showTab(S, index) {
    S.tab = index;
    S.grids.forEach((grid, t) => (grid.hidden = t !== index));
    [...tabsEl.children].forEach((btn, t) => btn.setAttribute("aria-selected", t === index));
  }

  // Shape of the image so the selection box fits it
  function aspectOf(piece) {
    return piece.naturalWidth && piece.naturalHeight ? piece.naturalWidth / piece.naturalHeight : 1;
  }

  // Stop stickers growing bigger than the slide, stretch is the height multiplier
  function maxScale(piece, stretch = 1) {
    return Math.min(100, ((100 / SLIDE_RATIO) * aspectOf(piece)) / stretch) / BASE;
  }

  // Sticker size in screen pixels, r is the slide's rectangle
  function sizeOf(r, rec, piece) {
    const stretch = rec.stretch || 1;
    const w = (BASE / 100) * Math.min(rec.scale, maxScale(piece, stretch)) * r.width;
    return { w, h: (w / aspectOf(piece)) * stretch };
  }

  // Use the live drag values so the sticker doesn't flicker back to the last synced position
  function recFor(S, id) {
    return drag && drag.slide === S && drag.id === id ? drag.rec : S.current.stickers[id];
  }

  // Find the top layer so a touched or newly placed sticker can go in front
  function topZ(S) {
    let top = 0;
    for (const rec of Object.values(S.current.stickers)) {
      if (rec && rec.on && rec.z > top) top = rec.z;
    }
    return top;
  }

  // Position, size and turn an element to match a sticker's saved values
  function placeAt(el, rec, piece) {
    const stretch = rec.stretch || 1;
    const scale = Math.min(rec.scale, maxScale(piece, stretch));
    el.style.left = rec.x * 100 + "%";
    el.style.top = rec.y * 100 + "%";
    el.style.width = BASE * scale + "%";
    const turn = `translate(-50%, -50%) rotate(${rec.rot}deg)`; // Position by the centre so rotating pivots around the middle
    if (el === selection || el.classList.contains("lockbox")) {
      // The outline gets a real height, so its line and handles stay crisp
      el.style.height = stretch === 1 ? "" : (BASE * scale * SLIDE_RATIO * stretch) / aspectOf(piece) + "%";
      el.style.transform = turn;
    } else {
      // The sticker is squashed by a transform, not given a height, because an SVG keeps its shape inside a box that changes shape
      el.style.transform = stretch === 1 ? turn : `${turn} scale(1, ${stretch})`;
    }
  }

  // The lock on a sticker if someone else is editing it, otherwise null
  // Locks are shared in the slide's data: { by, color, t }, t changes each time the editor re-announces
  function lockedByOther(S, id) {
    const lock = S.current.locks && S.current.locks[id];
    if (!lock || !lock.by || lock.by === ME) return null;
    // Judged by this device's own clock: a lock that hasn't changed for a while has been abandoned
    const now = Date.now();
    const seen = S.seen[id];
    if (!seen || seen.by !== lock.by || seen.t !== lock.t) {
      S.seen[id] = { by: lock.by, t: lock.t, at: now };
      return lock;
    }
    return now - seen.at > LOCK_STALE_MS ? null : lock;
  }

  // Claim or let go of a sticker, shared so everyone else sees it
  function setLock(S, id, lock) {
    const next = lock ? { ...lock } : { by: null };
    S.current = { ...S.current, locks: { ...S.current.locks, [id]: next } };
    S.handle.setData((draft) => {
      if (draft.locks) draft.locks[id] = { ...next };
      else draft.locks = { [id]: { ...next } }; // First lock on this slide, see colours
    });
  }

  // Select a sticker for editing, false if someone else is already editing it
  function select(S, id) {
    if (readOnly()) return false; // Frozen, or being presented
    if (selectedId === id) return true;
    if (lockedByOther(S, id)) return false;
    deselect();
    selectedId = id;
    myColor = `hsl(${Math.floor(Math.random() * 360)}, 85%, 48%)`;
    setLock(S, id, { by: ME, color: myColor, t: Date.now() });
    return true;
  }

  // Stop editing, which lets someone else pick the sticker up
  function deselect() {
    if (!selectedId) return;
    const S = slides[active];
    const id = selectedId;
    selectedId = null; // Before the lock is let go, which can redraw straight away
    const lock = S.current.locks && S.current.locks[id];
    if (S.handle && lock && lock.by === ME) setLock(S, id, null);
  }

  // Freeze or unfreeze every slide for everyone, shared through the lock button's own data
  function setFrozen(value) {
    frozen = value;
    deselect();
    closePicker();
    lockHandle.setData((draft) => {
      draft.locked = value;
    });
    slides.forEach((S) => render(S));
  }

  // Make the screen match the data, so changes from anyone appear the same way as your own
  function render(S) {
    const isActive = S === slides[active];

    // Frozen: drop any selection, drag and open colour window, and show the lock button held down
    if (isActive) {
      document.body.classList.toggle("frozen", readOnly());
      lockBtn.setAttribute("aria-pressed", String(frozen));
      lockBtn.textContent = frozen ? "Unlock" : "Lock";
      resetBtn.disabled = frozen; // Nothing can be removed while the slides are locked
      if (readOnly()) {
        if (drag && drag.slide === S) drag = null;
        deselect();
        if (pickerFor) closePicker();
      }
    }

    // Someone else got the sticker first (two picked it at once), so this person's edit ends
    if (isActive && selectedId && lockedByOther(S, selectedId)) {
      selectedId = null;
      if (drag && drag.slide === S) drag = null;
    }

    for (const def of S.stickers) {
      const { slot, piece, thumb } = S.parts[def.id];
      const rec = recFor(S, def.id);
      const on = Boolean(rec && rec.on);
      slot.classList.toggle("empty", on); // Fades the bank thumb copy so you can see what is in use
      // Shape colour is shared, so the bank thumbnail and the shape on the slide always match, for everyone
      const color = isSvg(def) ? S.current.colors[def.id] || (rec && rec.color) : null; // rec.color is from before colours were shared
      applyColor(thumb, color);
      applyColor(piece, color);
      // The same shape in the slide's small copy, placed from the same data so it follows every move
      let tp = S.thumbPieces[def.id];
      if (on) {
        if (!tp) {
          tp = document.createElement("img");
          tp.className = "tpiece";
          tp.src = def.src;
          tp.alt = "";
          tp.draggable = false;
          S.thumbPieces[def.id] = tp;
        }
        if (tp.parentNode !== S.thumbEl) S.thumbEl.append(tp);
        placeAt(tp, rec, piece);
        tp.style.zIndex = rec.z;
        applyColor(tp, color);
      } else if (tp) {
        tp.remove();
      }
      const lock = on ? lockedByOther(S, def.id) : null;
      piece.classList.toggle("locked", Boolean(lock));
      let box = S.lockBoxes[def.id];
      if (lock && isActive) {
        if (!box) {
          box = document.createElement("div");
          box.className = "lockbox";
          overlay.append(box);
          S.lockBoxes[def.id] = box;
        }
        box.hidden = false;
        box.style.setProperty("--lock", lock.color || "#e03030");
        placeAt(box, rec, piece);
        box.style.aspectRatio = aspectOf(piece);
      } else if (box) {
        box.hidden = true;
      }
      if (on) {
        if (piece.parentNode !== S.el) S.el.append(piece);
        placeAt(piece, rec, piece);
        piece.style.zIndex = rec.z;
      } else {
        piece.remove();
        if (isActive && selectedId === def.id) selectedId = null;
      }
    }

    // Only the active slide has a selection box
    if (!isActive) return;

    const selRec = selectedId && recFor(S, selectedId);
    if (selRec && selRec.on) {
      const { piece } = S.parts[selectedId];
      selection.hidden = false;
      placeAt(selection, selRec, piece);
      selection.style.aspectRatio = aspectOf(piece);
      fitHandles(S, selRec, piece);
    } else {
      selection.hidden = true;
    }
  }

  // Hide side handles that would crowd their neighbours on a small sticker
  // Keep the rotate handle on the top edge, drawing it in closer when there isn't room above for it on screen
  function fitHandles(S, rec, piece) {
    const r = S.el.getBoundingClientRect();
    const { w, h } = sizeOf(r, rec, piece);
    selection.classList.toggle("narrow", w < MIN_EDGE);
    selection.classList.toggle("short", h < MIN_EDGE);
    const up = Math.cos((rec.rot * Math.PI) / 180); // How far the sticker's own "up" points up the screen
    const edgeY = r.top + rec.y * r.height - (h / 2) * up; // Middle of the top edge, from the top of the screen
    const room = up > 0.01 ? (edgeY - TOP_MARGIN) / up : Infinity;
    selection.style.setProperty("--gap", clamp(room, ROTATE_MIN_GAP, ROTATE_GAP) + "px");
  }

  // Show the change instantly so it never feels laggy, then share it with everyone
  function write(S, id, rec) {
    const next = { ...rec };
    S.current = { ...S.current, stickers: { ...S.current.stickers, [id]: next } };
    S.handle.setData((draft) => {
      draft.stickers[id] = { ...next };
    });
  }

  // Share a drag as it happens without flooding the network, forced at the end so the final spot is saved
  function flush(force) {
    if (!drag || !drag.dirty) return;
    const now = performance.now();
    if (!force && now - lastWrite < WRITE_MS) return;
    lastWrite = now;
    write(drag.slide, drag.id, drag.rec);
    drag.dirty = false;
  }

  // Keep following the finger or mouse even when it leaves the sticker, so drags don't drop
  // Returns a function that stops following early
  function track(startEvent, { move, end }) {
    const pid = startEvent.pointerId;
    const onMove = (e) => {
      if (e.pointerId === pid) move(e);
    };
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
    const finish = (e) => {
      if (e.pointerId !== pid) return;
      stop();
      end(e);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return stop;
  }

  // Take a sticker off the slide so it can be used again
  function returnToBank(S, id) {
    if (readOnly() || lockedByOther(S, id)) return; // Frozen, or someone else is editing it
    if (selectedId === id) deselect();
    write(S, id, { on: false });
    render(S);
  }

  // Pressing a bank sticker
  // Already on the slide: a long press takes it off, so a stray touch can't
  // Touch: a short hold picks it up, so swiping still scrolls the bank
  // Mouse: picks it up straight away
  function startBankDrag(e, S, def) {
    if (e.button > 0 || readOnly()) return; // Frozen slides can't be added to or taken from
    const rec = S.current.stickers[def.id];
    // A quick press on a shape opens its colour window, so pressing it again closes it
    const reopen = pickerFor && pickerFor.def === def;
    const tap = isSvg(def) ? () => !reopen && openPicker(S, def) : null;
    if (rec && rec.on) {
      holdThen(e, LONG_PRESS_MS, () => returnToBank(S, def.id), tap);
      return;
    }
    if (e.pointerType !== "touch") {
      e.preventDefault();
      if (!tap) {
        liftFromBank(e, e, S, def);
        return;
      }
      // Pressing and letting go in place opens the window, moving off carries the shape
      const stop = track(e, {
        move: (ev) => {
          if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) <= HOLD_SLOP) return;
          stop();
          liftFromBank(e, ev, S, def);
        },
        end: (ev) => {
          if (ev.type === "pointerup") tap();
        },
      });
      return;
    }
    holdThen(e, HOLD_MS, (latest) => liftFromBank(e, latest, S, def), tap);
  }

  // Tell a deliberate hold from a swipe or tap, only act if the pointer stays put
  // tap, if given, runs when the pointer is let go in place before the hold is long enough
  function holdThen(e, ms, action, tap) {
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
        if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > HOLD_SLOP) cancel();
      },
      end: (ev) => {
        cancel();
        if (tap && ev.type === "pointerup") tap();
      },
    });
  }

  // Let a sticker be dragged out of the bank and dropped onto the slide
  function liftFromBank(startEvent, pos, S, def) {
    const { slot } = S.parts[def.id];
    const ghost = document.createElement("img");
    ghost.className = "ghost";
    ghost.src = def.src;
    applyColor(ghost, S.current.colors[def.id]);
    ghost.style.width = (S.el.getBoundingClientRect().width * BASE) / 100 + "px"; // Same size as it will land, so the drop looks the same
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
        if (ev.type !== "pointerup") return; // Cancelled, so nothing gets placed
        const r = S.el.getBoundingClientRect();
        const inside =
          ev.clientX >= r.left && ev.clientX <= r.right &&
          ev.clientY >= r.top && ev.clientY <= r.bottom;
        const existing = S.current.stickers[def.id];
        if (!inside || (existing && existing.on) || readOnly()) return; // Dropped off the slide, someone placed it first, or the slides were frozen while carrying it, so leave it
        write(S, def.id, {
          on: true,
          x: clamp((ev.clientX - r.left) / r.width, 0, 1),
          y: clamp((ev.clientY - r.top) / r.height, 0, 1),
          scale: 1,
          rot: 0,
          z: topZ(S) + 1, // Lands in front of the others
        });
        if (S === slides[active]) select(S, def.id);
        render(S);
      },
    });
  }

  // Shared by move and resize: redraw and share the sticker as the pointer moves, apply updates rec
  function dragSticker(e, S, id, start, rec, apply) {
    drag = { slide: S, id, rec, dirty: rec.z !== start.z };
    render(S);
    track(e, {
      move: (ev) => {
        if (!drag) return; // Someone else took the sticker mid-drag
        apply(ev);
        drag.dirty = true;
        render(S);
        flush(false);
      },
      end: () => {
        flush(true); // Share the final spot, the throttled writes may have skipped it
        drag = null;
        render(S);
      },
    });
  }

  // Let people select, move and layer stickers on the slide: touching selects it and brings it to the front
  function startMove(e, S, id) {
    if (e.button > 0) return;
    const start = S.current.stickers[id];
    if (!start || !start.on) return;
    e.preventDefault();
    if (!select(S, id)) return; // Someone else is editing it, so it can't be touched until they let go

    const r = S.el.getBoundingClientRect();
    const front = topZ(S);
    const rec = { ...start };
    if (start.z < front) rec.z = front + 1;

    dragSticker(e, S, id, start, rec, (ev) => {
      rec.x = clamp(start.x + (ev.clientX - e.clientX) / r.width, 0, 1);
      rec.y = clamp(start.y + (ev.clientY - e.clientY) / r.height, 0, 1);
    });
  }

  // Start of a press on one of the selected sticker's handles, null if there is nothing to drag
  function grabSelected(e) {
    if (e.button > 0 || !selectedId || readOnly()) return null;
    const S = slides[active];
    const start = S.current.stickers[selectedId];
    if (!start || !start.on) return null;
    e.preventDefault();
    return { S, id: selectedId, start, r: S.el.getBoundingClientRect() };
  }

  // Resize from a side or corner while the opposite one stays put: corners keep the sticker's shape, sides stretch it one way
  function startResize(e, hx, hy) {
    const grab = grabSelected(e);
    if (!grab) return;
    const { S, id, start, r } = grab;
    const piece = S.parts[id].piece;
    const stretch0 = start.stretch || 1;
    const scale0 = Math.min(start.scale, maxScale(piece, stretch0));
    const { w: w0, h: h0 } = sizeOf(r, start, piece);
    const minW = (BASE / 100) * MIN_SCALE * r.width;
    const minH = minW / aspectOf(piece);
    const cos = Math.cos((start.rot * Math.PI) / 180);
    const sin = Math.sin((start.rot * Math.PI) / 180);
    const toScreen = (u, v) => [u * cos - v * sin, u * sin + v * cos]; // Across and down the sticker's own axes, turned to match the screen

    const [ox, oy] = toScreen((-hx * w0) / 2, (-hy * h0) / 2);
    const ax = r.left + start.x * r.width + ox; // The opposite side or corner, which doesn't move
    const ay = r.top + start.y * r.height + oy;
    const [hxPx, hyPx] = toScreen(hx * w0, hy * h0);
    const grabX = e.clientX - (ax + hxPx); // Where on the handle it was grabbed, so the sticker doesn't jump
    const grabY = e.clientY - (ay + hyPx);
    const rec = { ...start };

    dragSticker(e, S, id, start, rec, (ev) => {
      const dx = ev.clientX - grabX - ax;
      const dy = ev.clientY - grabY - ay;
      const du = dx * cos + dy * sin; // Pointer across and down the sticker's own axes
      const dv = dy * cos - dx * sin;
      let w, h;
      if (hx && hy) {
        const s = clamp(
          (hx * du * w0 + hy * dv * h0) / (w0 * w0 + h0 * h0), // How far along the diagonal the pointer is
          Math.max(minW / w0, minH / h0),
          Math.min(r.width / w0, r.height / h0)
        );
        w = w0 * s;
        h = h0 * s;
      } else {
        w = hx ? clamp(hx * du, minW, r.width) : w0;
        h = hy ? clamp(hy * dv, minH, r.height) : h0;
      }
      const grow = w / w0;
      rec.scale = scale0 * grow;
      if (!(hx && hy)) rec.stretch = (stretch0 * (h / h0)) / grow; // Corners keep the shape, so only sides change it
      const [nx, ny] = toScreen((hx * w) / 2, (hy * h) / 2);
      rec.x = clamp((ax + nx - r.left) / r.width, 0, 1);
      rec.y = clamp((ay + ny - r.top) / r.height, 0, 1);
    });
  }

  // Turn the sticker by circling the rotate handle around its centre
  function startRotate(e) {
    const grab = grabSelected(e);
    if (!grab) return;
    const { S, id, start, r } = grab;
    const cx = r.left + start.x * r.width;
    const cy = r.top + start.y * r.height;
    const a0 = Math.atan2(e.clientY - cy, e.clientX - cx); // Where it was grabbed, so the sticker turns by the change and doesn't jump
    const rec = { ...start };
    dragSticker(e, S, id, start, rec, (ev) => {
      const a = Math.atan2(ev.clientY - cy, ev.clientX - cx);
      rec.rot = start.rot + ((a - a0) * 180) / Math.PI;
    });
  }

  // Return the selected sticker to the bank so it can be used again
  removeBtn.addEventListener("click", () => {
    if (selectedId) returnToBank(slides[active], selectedId);
  });

  // Tidy away the outline and handles when you press elsewhere
  document.addEventListener("pointerdown", (e) => {
    if (!selectedId || e.target.closest(".piece, .selection")) return;
    deselect();
    render(slides[active]);
  });

  // Let go of the sticker when the page is closed, the stale timeout covers it if this doesn't get sent
  window.addEventListener("pagehide", deselect);

  // Handle sizes and the rotate handle's side depend on pixels, so refit them when the window changes shape
  window.addEventListener("resize", () => render(slides[active]));

  lockBtn.addEventListener("click", () => lockHandle && setFrozen(!frozen));

  // Reset: every shape on every slide goes back to the bank, for everyone, after checking
  resetBtn.addEventListener("click", () => {
    if (frozen) return;
    const used = (S) => Object.entries(S.current.stickers).filter(([, rec]) => rec && rec.on).map(([id]) => id);
    if (!slides.some((S) => used(S).length)) return; // Nothing on any slide
    if (!window.confirm("Put every shape on every slide back in the bank? This is for everyone and can't be undone.")) return;
    deselect();
    closePicker();
    for (const S of slides) {
      const ids = used(S);
      if (!ids.length) continue;
      // Anyone's lock on these goes too, so nothing is left outlined for a shape that is no longer on the slide
      S.current = {
        ...S.current,
        stickers: { ...S.current.stickers, ...Object.fromEntries(ids.map((id) => [id, { on: false }])) },
        locks: { ...S.current.locks, ...Object.fromEntries(ids.map((id) => [id, { by: null }])) },
      };
      S.handle.setData((draft) => {
        for (const id of ids) {
          draft.stickers[id] = { on: false };
          if (draft.locks) draft.locks[id] = { by: null };
        }
      });
    }
    slides.forEach((S) => render(S));
  });

  // Export: each slide is drawn onto a canvas the way it looks on screen, then the pictures are packed into a PDF, one per page
  const exportBtn = document.getElementById("export");
  const EXPORT_W = 1920; // Pixels across each page, the height follows the slide's shape

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load " + src));
      img.src = src;
    });
  }

  // A shape painted a single colour, the same result as the colour filter on screen
  function tinted(img, color, w, h) {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  async function slideToJpeg(S) {
    const W = EXPORT_W;
    const H = Math.round(W / SLIDE_RATIO);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, W, H);

    // Background fills the slide, cropped to fit, like background-size: cover
    const bg = SLIDES[S.folder].background;
    if (bg) {
      const img = await loadImage(`stickers/${encodeURIComponent(S.folder)}/${encodeURIComponent(bg)}`);
      const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      g.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    }

    // Shapes lowest layer first, placed from the same saved values as placeAt()
    const placed = S.stickers
      .map((def) => ({ def, rec: S.current.stickers[def.id] }))
      .filter(({ rec }) => rec && rec.on)
      .sort((a, b) => a.rec.z - b.rec.z);
    for (const { def, rec } of placed) {
      const img = await loadImage(def.src);
      const aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
      const stretch = rec.stretch || 1;
      const scale = Math.min(rec.scale, Math.min(100, ((100 / SLIDE_RATIO) * aspect) / stretch) / BASE);
      const w = (BASE * scale * W) / 100;
      const h = w / aspect;
      const color = isSvg(def) ? S.current.colors[def.id] || rec.color : null;
      const source = validColor(color) ? tinted(img, color, w, h) : img;
      g.save();
      g.translate(rec.x * W, rec.y * H);
      g.rotate((rec.rot * Math.PI) / 180);
      g.scale(1, stretch);
      g.drawImage(source, -w / 2, -h / 2, w, h);
      g.restore();
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92)); // Throws if the canvas was tainted, see below
    if (!blob) throw new Error("Could not save the slide as a picture");
    return { bytes: new Uint8Array(await blob.arrayBuffer()), w: W, h: H };
  }

  // A minimal PDF: one page per picture, each page the picture's size in points
  function makePdf(pages) {
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [];
    let length = 0;
    const add = (data) => {
      const bytes = typeof data === "string" ? enc.encode(data) : data;
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (n, body) => {
      offsets[n] = length;
      add(`${n} 0 obj\n`);
      add(body);
      add("\nendobj\n");
    };
    add("%PDF-1.4\n");
    const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    pages.forEach((p, i) => {
      const page = 3 + i * 3;
      const ptW = 960;
      const ptH = Math.round((ptW * p.h) / p.w);
      const draw = `q ${ptW} 0 0 ${ptH} 0 0 cm /Im0 Do Q`;
      object(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R >>`);
      offsets[page + 1] = length;
      add(`${page + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>\nstream\n`);
      add(p.bytes);
      add("\nendstream\nendobj\n");
      object(page + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
    });
    const count = 3 + pages.length * 3;
    const xref = length;
    add(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let n = 1; n < count; n++) add(String(offsets[n]).padStart(10, "0") + " 00000 n \n");
    add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: "application/pdf" });
  }

  exportBtn.addEventListener("click", async () => {
    exportBtn.disabled = true;
    try {
      const pages = [];
      for (const S of slides) pages.push(await slideToJpeg(S));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(makePdf(pages));
      link.download = "presentation.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch (err) {
      // A page opened straight from disk can't be read back as a picture, the live site can
      console.error(err);
      window.alert("The PDF couldn't be made. If this page is open from a file, try the live site instead.");
    } finally {
      exportBtn.disabled = false;
    }
  });

  // Present: the slide fills the screen, with the arrow keys moving through the slides, Escape leaves
  // The whole header goes full screen, it holds the slide, and nothing can be edited while it is
  const dock = document.querySelector(".dock");
  // From the first slide, or from the one being looked at
  function present(from) {
    if (from !== undefined) show(from);
    if (dock.requestFullscreen) dock.requestFullscreen();
    else if (dock.webkitRequestFullscreen) dock.webkitRequestFullscreen(); // Older Safari
  }
  presentBtn.addEventListener("click", () => present(0));
  presentCurrentBtn.addEventListener("click", () => present());
  document.addEventListener("fullscreenchange", () => {
    presenting = document.fullscreenElement === dock;
    if (presenting) {
      deselect();
      closePicker();
    }
    slides.forEach((S) => render(S)); // Redraws with the new size and drops any selection outline
  });
  document.addEventListener("keydown", (e) => {
    if (!presenting) return;
    const forward = ["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key);
    const back = ["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key);
    if (!forward && !back) return;
    e.preventDefault(); // Stops the page scrolling or a focused button being pressed
    show(active + (forward ? 1 : -1));
  });
  prevBtn.addEventListener("click", () => show(active - 1));
  nextBtn.addEventListener("click", () => show(active + 1));

  // Flash the pressed button gold, done here because show() can disable it straight away and the CSS pressed look would vanish with it
  for (const btn of [prevBtn, nextBtn]) {
    btn.addEventListener("click", () => {
      btn.classList.remove("flash");
      void btn.offsetWidth; // Reading the width makes the browser restart the animation if pressed again mid-flash
      btn.classList.add("flash");
    });
    btn.addEventListener("animationend", () => btn.classList.remove("flash"));
  }

  // Turn the SLIDES list into slides with their sticker images
  slides = Object.entries(SLIDES).map(([folder, slide]) => buildSlide(folder, slide));

  // The slide list for desktop: a number and a small live copy of each slide, pressing one opens it
  slides.forEach((S, n) => {
    S.item = document.createElement("button");
    S.item.type = "button";
    S.item.className = "slide-item";
    S.item.setAttribute("aria-label", `Slide ${n + 1}: ${S.title}`);
    const num = document.createElement("span");
    num.className = "num";
    num.textContent = n + 1;
    S.item.append(num, S.thumbEl);
    S.item.addEventListener("click", () => show(n));
    sidebar.append(S.item);
  });

  // Share each slide's data so everyone sees the same stickers, saved between visits
  // Dynamic import keeps this a plain script, so the page still works opened from disk
  // Page only appears once sharing is ready, so early changes aren't lost
  import("https://unpkg.com/playhtml@latest").then(({ playhtml }) => {
    for (const S of slides) {
      S.handle = playhtml.register(S.el, {
        defaultData: { stickers: {}, locks: {}, colors: {} },
        update: ({ data }) => {
          S.current =
            data && data.stickers
              ? { ...data, locks: data.locks || {}, colors: data.colors || {} }
              : { stickers: {}, locks: {}, colors: {} };
          render(S);
        },
      });
    }

    // The lock is its own piece of shared data, so one press freezes or unfreezes every slide for everyone
    lockHandle = playhtml.register(lockBtn, {
      defaultData: { locked: false },
      update: ({ data }) => {
        frozen = Boolean(data && data.locked);
        slides.forEach((S) => render(S));
      },
    });

    // Keep announcing the selected sticker is still being edited, and re-check for locks that have gone quiet
    setInterval(() => {
      const S = slides[active];
      const lock = selectedId && S.current.locks[selectedId];
      if (lock && lock.by === ME) setLock(S, selectedId, { by: ME, color: myColor, t: Date.now() });
      render(S);
    }, LOCK_BEAT_MS);

    nav.hidden = false;
    lockBtn.hidden = false; // Still only seen on desktop, see .desktop-only
    presentBtn.hidden = false;
    presentCurrentBtn.hidden = false;
    resetBtn.hidden = false;
    exportBtn.hidden = false;
    tabsEl.hidden = false;
    clippy.hidden = false;
    show(0);
    playhtml.init();
  });
})();
