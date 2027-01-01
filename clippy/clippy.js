// azuell 2026
// Clippy

const Clippy = (() => {

  //#region SETTINGS --------------------

  const FOLDER = "clippy/animations/";
  const REST = "35-RESTPOSE";
  const BONK = {file: "18-GETATTENTION", ms: 2550};
  const BONK_PHRASE = "Ow!";

  const REST_MIN_MS = 4000;
  const REST_MAX_MS = 10000;

  const IDLES = [
    {file: "05-IDLEFINGERTAP", ms: 1050},
    {file: "06-IDLESIDETOSIDE", ms: 5600},
    {file: "07-IDLEEYEBROWRAISE", ms: 1400},
    {file: "14-HEARING-1", ms: 5300},
    {file: "27-IDLEROPEPILE", ms: 7400},
    {file: "28-IDLESNOOZE", ms: 13500},
    {file: "29-IDLEHEADSCRATCH", ms: 1800},
    {file: "43-IDLE1-1", ms: 7200}
  ];

  //#endregion

  //#region PAGE ELEMENTS --------------------

  const banner = document.getElementById("clippy");
  const img = document.getElementById("clippy-img");
  const speech = document.getElementById("speech");

  //#endregion

  //#region STATE --------------------

  let tip = "";           // Current slide tip
  let timer = null;       // Count to Clippys next animation
  let bonking = false;    // Mid bonk flag
  let lastIdle = null;    // Last animation to avoid duplicate back to back

  //#endregion

  //#region HELPERS --------------------

  // Play animation
  function play(file) {
    img.src = FOLDER + file + ".webp";
  }

  //#endregion

  //#region CLIPPY MODES --------------------

  // Reset after new tip or bonk
  function idle() {
    bonking = false;
    speech.textContent = tip;
    rest();
  }

  // Rest
  function rest() {
    clearTimeout(timer);
    play(REST);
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

    play(next.file);
    timer = setTimeout(rest, next.ms);
  }

  // Bonk animation
  function bonk() {
    // Check not already mid-bonk
    if (bonking) {
      return;
    }
    bonking = true;
    clearTimeout(timer);
    play(BONK.file);
    speech.textContent = BONK_PHRASE;
    timer = setTimeout(idle, BONK.ms);
  }

  //#endregion

  //#region PAGE EVENTS --------------------

  img.addEventListener("click", bonk);

  //#endregion

  //#region START --------------------

  // Download all animations
  for (const file of [REST, BONK.file, ...IDLES.map((idle) => idle.file)]) {
    new Image().src = FOLDER + file + ".webp";
  }

  //#endregion

  // What script.js can use
  return {
    // New slide, new tip
    say(text) {
      tip = text;
      idle();
    },

    // Page ready, release Clippy
    show() {
      banner.hidden = false;
    },
  };

})();