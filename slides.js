// azuell 2026
// Slide information, shared by editor and control page

const SLIDES = {
  "slide-1": {
    title: "Intro",
    tip: {text: "Hello! I'm Clippy. It's Clippy time! Let's learn how this works.", animation: "34-EXPLAIN"},
    background: "background.jpg",
    files: {
      "Picture": [],
      "Text": [],
    },
  },
  "slide-2": {
    title: "Cats",
    tip: "Yapper yapper. Way too much text. Here I am putting a lot of words and trying to make a really long sentence to see what happens when there are in fact way too much stuff for myself CLippy here to say. Maybe a few extra words will be good for good measure. To be honest I will ensure they aren't this long but lets test anywayyyyyy yippee",
    files: {
      "Picture": ["Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg", "Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg", "Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg", "Business-Cat.jpg", "Nyan2.gif", "Epic-LongBattle.jpg", "Longcat_is_loooooooooong.jpg"],
    },
  }
};

// Unique id for playhtml
const slideId = (folder) => "slide-" + folder.replace(/[^\w-]/g, "_");