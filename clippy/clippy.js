// azuell 2026
// Clippy

const Clippy = (() => {

  //#region SETTINGS --------------------

  const FOLDER = "clippy/animations/";

  // Duration of one play of each animation, in ms
  const DURATIONS = {
    "01-GESTURELEFT": 2950,
    "02-GESTUREDOWN": 2150,
    "03-GESTURERIGHT": 3150,
    "04-GESTUREUP": 2700,
    "05-IDLEFINGERTAP": 1050,
    "06-IDLESIDETOSIDE": 5600,
    "07-IDLEEYEBROWRAISE": 1400,
    "08-GETARTSY": 4800,
    "09-LOOKDOWNRIGHT": 1700,
    "10-LOOKDOWN": 1700,
    "11-LOOKDOWNLEFT": 1700,
    "12-LOOKRIGHT": 1700,
    "13-LOOKLEFT": 1700,
    "14-HEARING-1": 5300,
    "15-LOOKUPRIGHT": 1700,
    "16-LOOKUP": 1700,
    "17-LOOKUPLEFT": 1700,
    "18-GETATTENTION": 2550,
    "19-WAVE": 4800,
    "20-SAVE": 5430,
    "21-CONGRATULATE": 4300,
    "22-PROCESSING": 3700,
    "23-GOODBYE": 4350,
    "24-PRINT": 8300,
    "25-CHECKINGSOMETHING": 6540,
    "26-EMPTYTRASH": 4900,
    "27-IDLEROPEPILE": 7400,
    "28-IDLESNOOZE": 13500,
    "29-IDLEHEADSCRATCH": 1800,
    "30-SENDMAIL": 6700,
    "31-SEARCHING": 8000,
    "32-THINKING": 4400,
    "33-WRITING": 8300,
    "34-EXPLAIN": 1400,
    "35-RESTPOSE": 0,
    "36-SHOW": 400,
    "37-HIDE": 400,
    "38-GETTECHY": 4400,
    "39-GETWIZARDY": 4300,
    "40-ALERT": 2300,
    "41-IDLEATOM": 4400,
    "42-GREETING": 4350,
    "43-IDLE1-1": 7200,
  };

  const REST = "35-RESTPOSE";
  const BONK = "18-GETATTENTION";
  const BONK_PHRASE = "Ow!";

  const REST_MIN_MS = 4000;
  const REST_MAX_MS = 10000;

  // Fidget idle animations
  const IDLES = [
    "05-IDLEFINGERTAP",
    "06-IDLESIDETOSIDE",
    "07-IDLEEYEBROWRAISE",
    "14-HEARING-1",
    "27-IDLEROPEPILE",
    "29-IDLEHEADSCRATCH",
    "43-IDLE1-1",
  ];

  //#endregion

  //#region PAGE ELEMENTS --------------------

  const banner = document.getElementById("clippy");
  const img = document.getElementById("clippy-img");
  const speech = document.getElementById("speech");

  //#endregion

  //#region STATE --------------------

  let tip = {text: ""};         // Current slide tip
  let timer = null;             // Count to Clippys next animation
  let bonking = false;          // Mid bonk flag
  let lastIdle = null;          // Last animation to avoid duplicate back to back
  let tutorial = null;          // Current slides tutorial
  let step = 0;                 // Current tutorial step
  const progress = new Map();   // Tutorial progress per slide
  let busyUntil = 0;            // WHen current animation finishes

  //#endregion

  //#region HELPERS --------------------

  // Play animation
  function play(file) {
    img.src = FOLDER + file + ".webp";
  }

  // Play an animation once through and queue next action
  function playOnce(file, then) {
    clearTimeout(timer);
    play(file);
    busyUntil = Date.now() + DURATIONS[file];
    timer = setTimeout(then, DURATIONS[file]);
  }

  //#endregion

  //#region CLIPPY MODES --------------------

  // Reset after new tip or bonk
  function idle(withAnimation) {
    bonking = false;
    speech.textContent = tip.text;
    if (!withAnimation || !tip.animation) {
      rest();
      return;
    }
    clearTimeout(timer);
    const wait = Math.max(0, busyUntil - Date.now());
    timer = setTimeout(() => playOnce(tip.animation, rest), wait);
  }

  // Rest
  function rest() {
    clearTimeout(timer);
    play(REST);
    busyUntil = 0;
    const wait = REST_MIN_MS + Math.random() * (REST_MAX_MS - REST_MIN_MS);
    timer = setTimeout(fidget, wait);
  }

  // Idle fidget animation
  function fidget() {
    let next;
    do {
      next = IDLES[Math.floor(Math.random() * IDLES.length)];
    } while (next === lastIdle && IDLES.length > 1);
    lastIdle = next;

    playOnce(next, rest);
  }

  // Bonk animation
  function bonk() {
    // Check not already mid-bonk
    if (bonking) {
      return;
    }
    bonking = true;
    speech.textContent = BONK_PHRASE;
    playOnce(BONK, idle);
  }

  //#endregion

  //#region TALKING --------------------

  // Say a line
  function say(line) {
    tip = typeof line === "string" ? {text: line} : line;
    idle(true);
  }

  // Waiting for tutorial task
  function waiting() {
    return Boolean(tutorial && tutorial[step].task);
  }

  // Completed an action, move on if correct tutorial task
  function did(task) {
    if (!waiting() || tutorial[step].task !== task) {
      return;
    }
    step = Math.min(step + 1, tutorial.length - 1);
    progress.set(tutorial, step);
    say(tutorial[step]);
  }

  //#endregion

  //#region PAGE EVENTS --------------------

  img.addEventListener("click", bonk);

  //#endregion

  //#region START --------------------

  // Download all animations
  const tipAnimations = Object.values(SLIDES)
    .flatMap((slide) => [slide.tip, ...(slide.tutorial || [])])
    .map((line) => line && line.animation)
    .filter(Boolean);
  for (const file of new Set([REST, BONK, ...IDLES, ...tipAnimations])) {
    new Image().src = FOLDER + file + ".webp";
  }

  //#endregion

  //#region TUTORIAL

  // Reset tutorial progress
  function restart() {
    progress.clear();
  }

  //#endregion

  // What script.js can use
  return {
    // New slide, new tip/tutorial
    slide(S) {
      tutorial = S.tutorial || null;
      step = tutorial ? progress.get(tutorial) || 0 : 0;
      say(tutorial ? tutorial[step] : S.tip);
    },

    // Something happened
    did,

    // Tutorial still going
    waiting,

    // Reset tutorials
    restart,

    // Page ready, release Clippy
    show() {
      banner.hidden = false;
    },
  };

})();