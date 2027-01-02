// azuell 2026
// Slide information, shared by editor and control page

const SLIDES = {
  "slide-0": {
    title: "Tutorial",
    tutorial: [
      {text: "Hello! Tap the Settings tab",                         animation: "34-EXPLAIN",    task: "settings"},
      {text: "Change your colour",                                  animation: "04-GESTUREUP",  task: "colour"},
      {text: "Return to picture tab, drag an image onto the sldie", animation: "04-GESTUREUP",  task: "place"},
      {text: "Use one of the white dots to reszie",                 animation: "08-GETARTSY",   task: "resize"},
      {text: "And use the green dot to rotate",                     animation: "39-GETWIZARDY", task: "rotate"},
      {text: "Finally delete by holding it in the bank",            animation: "26-EMPTYTRASH", task: "remove"},
      {text: "Done! Let's go join everyone else",                   animation: "21-CONGRATULATE"},
    ],
    files: {
      "Picture": ["Business-Cat.jpg"]
    },
  },
  "slide-1": {
    title: "Title",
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