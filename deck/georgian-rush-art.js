// Each character is one cell. Combine adjacent pixels of a colour into
// runs, so a sprite needs just one SVG path per ink (also usable by Path2D).
const inks = {
  k: "#172859", w: "#ffffff", i: "#ddf5ff", l: "#98ceff", b: "#4678fa", d: "#2047bb",
  c: "#65edf5", t: "#42e5ae", g: "#0ba681", f: "#087269", y: "#ffe563", o: "#ff963b",
  r: "#db492e", p: "#ff95a5", h: "#ee4663", v: "#a68afa", u: "#6944c0", a: "currentColor",
};

function cells(rows, scale = 1) {
  const paths = {};
  rows.trim().split(/\s+/).forEach((row, y) => {
    for (const run of row.matchAll(/([a-z])\1*/g)) {
      const color = inks[run[1]];
      const width = run[0].length * scale;
      paths[color] = (paths[color] || "") + `M${run.index * scale} ${y * scale}h${width}v${scale}h-${width}Z`;
    }
  });
  return Object.entries(paths);
}
function paint(paths) {
  return paths.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join("");
}
export function sprite(rows, className, size = 16, pixels = size) {
  return `<svg class="${className}" width="${pixels}" height="${pixels}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" aria-hidden="true">${paint(cells(rows))}</svg>`;
}

// A little plug-eared helper for the event screens and game.
export const rushMark = cells(`
..kk........kk
..kck......kck
..ktk......ktk
..kkkkkkkkkkkk
.kwwwwwwwwwwwlk
kwiillllllllilbk
kwlkkkkkkkkkklbk
kwkddkdddkddkibk
kikdwkdddwkdkibk
kikdckdtdckdkibk
kikddddtddddklbk
klbkkkkkkkkkklbk
.kblwwwwwwwwlbk
..kbbbbbbbbbbk
...kkk....kkk`, 3);
export const rushLogo = `<svg class="cr-logo" viewBox="0 0 48 48" shape-rendering="crispEdges" aria-hidden="true">${paint(rushMark)}</svg>`;

const tiles = {
  serve: `
..kkkkkkkkkkkk
.kwwwwwwwwwwwwk
.kibbbbbbbbbblk
.kbkwwkiwktkkdk
.kbkcckiikgkkdk
.kbkkkkkkkkkkdk
.kkkkkkkkkkkkkk
kwwwwwwwwwwwwwlk
kikddddddddddklk
kikdwkddddwkdklk
kikdckdccdckdklk
klkddddddddddkbk
kbbkkkkkkkkkkbdk
.kkbbbbbbbbbdkk
...kkk....kkk`,
  research: `
.....kkkkkk..gg
....kiiiillkgttg
.....kwwlk...gg
..gg.kwwlk
.gttgkwclk..g
..gg.kwwlk
....kwiitlk
...kwctttggk
..kwttwgttfgk
.kwtttttttgfgk
.kttktttttktgk
.kttktgggtktgk
.kggtttttttggk
.kfgggggggggfk
..kkkkkkkkkkk`,
  train: `
......kk
.....kyokk
.....kyyyok
..k..kwyyoork
.kokkwyyyyook
.koyyyyyywoyok
.kyywwyyyyyyok
kyyyyyyywwyyork
kyykyyyyyykyork
kooyykyykyyyork
.koyyykkyyyook
.kooyyyyyyorrk
..krroooorrkk
....kkkkkkk
...kk....kk`,
  package: `
......kkkk
....kkwwllkk
..kkwwyyoollkk
.kwwyywwlloollk
klkkyyllllookkdk
kbbbkkyyookkdddk
kbbbbbkkyydddddk
kbbbbbdkyydddddk
kbwcbbdkoodddldk
kbbbcbdkdddllddk
kbbbbbdkdddddddk
.kkbbbdkddddkkk
...kkbdkddkk
.....kkkkk`,
};
export const clusterIcon = (id) => sprite(tiles[id], "cr-tile");

// Controls use currentColor for the action glyphs so pressed, disabled and
// inverted buttons keep their regular states.
const icons = {
  calendar: `
...kk....kk
.kkkkkkkkkkkk
.khhkhhhhkhhk
.khhhhhhhhhhk
.kkkkkkkkkkkk
.kwwwwwwwwwik
.kwkkwkkwkkik
.kwwwwwwwwwik
.kwkkwkkwkkik
.kwwwwwwwwwik
.kiiiiiiiiiik
.kkkkkkkkkkkk`,
  cash: `
.....kkkkk
....kywyyok
...kywyyoyok
...kyyyoyyok
.kkkkkkkkkkkk
ktttttttttttgk
kgwtttggttwgfk
kgtttgyygttgfk
kgwtttggttwgfk
kgggggggggggfk
.kkkkkkkkkkkk`,
  mind: `
...kk.kk.kk
...kk.kk.kk
..kkkkkkkkkk
kkkyyyyyyyokkk
..kykkkkkkok
kkkykwkkwkokkk
..kykckkckok
kkkykkkkkkokkk
..kyyyyyyyok
kkkooooooorkkk
..kkkkkkkkkk
...kk.kk.kk
...kk.kk.kk`,
  gain: `
........kkkkkk
.........ktttk
.........kgttk
....kk..kgktgk
...kttkkgk.kkk
..kggtttk
.kgkkkggk..kkk
kgk...kk...ktk
kk..kkk....ktk
....ktk.kk.ktk
.kk.ktk.tk.kgk
.kk.kgk.gk.kgk
kkkkkkkkkkkkkk`,
  pitch: `
.........kkkk
.......kkwyyk
......kwyyook
.....kwykkook
..kkkwykwkyok
.klkwyykkyok
klkwyyyyyok
kkkbyyyyokk
..kbbbykllk
.kokbbkklk
kyokkk.kk
yok
yk`,
  briefcase: `
....kkkkkk
....koyyok
.kkkkkkkkkkkk
klyyyyyyyyyyok
kooooooooooork
kooooooooooork
kkkkkwwwwkkkkk
kooookyykooork
kooookkkkooork
krrrrrrrrrrrrk
.kkkkkkkkkkkk`,
  people: `
....kkk..kkk
...kwwlkkwtgk
...kllbkktggk
...kbbdk.gffk
....kkk..kkk
..kkkkkkkkggk
.kwwlllllkttgk
.klllllllkttgk
.kbbbbbbbkgffk
.kkkkkkkkkkkkk`,
  bolt: `
.......kkkkk
......kyyyk
.....kyyyk
....kwyyk
...kwyyok
..kwyyyykkkk
.kyyyyyyyyok
.kkkkoyyyok
....koyyok
...koyyok
...kyyok
..kyyok
..kyok
..kkk`,
  target: `
....kkkkkk..kk
..kkwwwwwwkkk
.kwwhhhhhkkkkk
.kwhwwwwkkwhk
kwhwwhhkkwwhwk
kwhwhhkkhhwhwk
kwhwhhkhhhwhwk
kwhwwhhhhwwhwk
.kwhwwwwwwhwk
.kwwhhhhhhwwk
..kkwwwwwwkk
....kkkkkk`,
  math: `
..kkkkkkkkkk
.kiiiiiiiiilk
.kidddddddilk
.kicccccccilk
.kiiiiiiiiilk
.kibbibbiddlk
.kibbibbiddlk
.kiiiiiiiiilk
.kibbibbioolk
.kibbibbioolk
.kllllllllllk
..kkkkkkkkkk`,
  help: `
....aaaaaa
..aawwwwwwaa
.awwaaaaaawwa
.awaa....aawa
awwa.....aawwa
aww.....aa.wwa
aww....aa..wwa
aww...aa...wwa
aww...aa...wwa
.aww......wwa
.awww.aa.wwwa
..aawwwwwwaa
....aaaaaa`,
  auto: `
...aa
...aa.....aa
..aaaa...aaaa
aaaaaaaa..aa
..aaaa
...aa...aa
.......aaaa
......aaaaaa
...aaaaaaaaaaa
......aaaaaa
.......aaaa
...aa...aa
........aa`,
  pulse: `
.....aa
.....aa
....aaaa
....aaaa..aa
....a..a..aa
aaaaa..a.aaaaa
.......a.aa
.......aaaa
........aa
........aa`,
  tick: `..........aa .........aaa ........aaa .......aaa aa....aaa aaa..aaa .aaaaaa ..aaaa ...aa`,
  next: `.....aa ......aa .......aa ........aa aaaaaaaaaaa aaaaaaaaaaa ........aa .......aa ......aa .....aa`,
  back: `....aa ...aa ..aa .aa aaaaaaaaaaa aaaaaaaaaaa .aa ..aa ...aa ....aa`,
  plus: `....aa ....aa ....aa ....aa aaaaaaaaaa aaaaaaaaaa ....aa ....aa ....aa ....aa`,
  minus: `.......... .......... .......... .......... aaaaaaaaaa aaaaaaaaaa`,
  close: `aa......aa aaa....aaa .aaa..aaa ..aaaaaa ...aaaa ...aaaa ..aaaaaa .aaa..aaa aaa....aaa aa......aa`,
};
export function icon(id) {
  const size = ["plus", "minus", "close"].includes(id) ? 10 : ["back", "next", "tick"].includes(id) ? 12 : 14;
  return sprite(icons[id], "cr-icon", size);
}
