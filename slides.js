// azuell 2026
// Slide information, shared by editor and control page

const SLIDES = {
  "slide-1": {
    title: "Intro",
    background: "background.jpg",
    files: {
      "Picture": [],
      "Text": [],
    },
  },
  "slide-2": {
    title: "Cats",
    files: {
      "Picture": ["Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg"],
    },
  }
};

// Unique id for playhtml
const slideId = (folder) => "slide-" + folder.replace(/[^\w-]/g, "_");