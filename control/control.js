// azuell 2026
// Slide control

(() => {
  const lockBtn = document.getElementById("lock");

  import("https://unpkg.com/playhtml@latest").then(async ({playhtml}) => {
    playhtml.init({room: "play-slides"});
    await playhtml.ready;

    // Shared lock state
    const lock = playhtml.createPageData("lock", {locked: false});

    // Button text matches state
    const showLock = (data) => {
      lockBtn.textContent = data.locked ? "Unlock" : "Lock";
    };
    showLock(lock.getData());
    lock.onUpdate(showLock);

    lockBtn.addEventListener("click", () => {
      lock.setData((draft) => {
        draft.locked = !draft.locked;
      });
    });
  });
})();