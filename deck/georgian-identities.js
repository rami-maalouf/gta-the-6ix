import { sprite } from "./georgian-rush-art.js";

// Tiny mascots for the eleven fictional businesses only.
const marks = {
  "Pine Relay": `
.......kk
......kttk...y
.....kwttgk.yyy
....kwtttggk.y
...kttttttgfk
....kkggggkk
...kttttttggk
..kwtttttttgfk
.kttktttttktgfk
..ktkttggtktgk
.kwpttttttttpgk
ktttttttttttggfk
kggggggggggggffk
.kkkkkoorokkkkk
.....korrrk
.....kkkkkk`,
  "Harbour Lens": `
......kkk
.....kwwlk
.....khhrk
...kkwwwwlkk
..kdkkcckkbdk
.kkkyywwyykkk
....khhhhrk
...kwwwwwilk
...kwhhhhrlk
...kwiiiiilk
..klkkddkkllk
.kkkcccccckkkk
ktwwwttwwttwwgtk
.kbbbbbbbbbbddk
..kkkkkkkkkkkk`,
  "Mint Circuit": `
..kkkk.....kkkk
..kttgk...kttgk
..ktgtgk.ktgtfk
...kkggkkgggkk
..k.k.kggk.k.k
..kkkkkkkkkkkk
kkktwwwwwwwwgkkk
..ktkkkkkkkkgk
kkktktkkkktkgkkk
..ktkckttkckgk
kkktkkkkkkkkgkkk
..ktttttttttgk
kkkgggggggggfkkk
..kkkkkkkkkkkk
..k.k.k..k.k.k`,
  "Polar Cart": `
...kk......kk
..kwik....kwik
..kkwwkkkkwwkk
..kwwwwwwwwwik
.kiwkkwwwwkkwik
.kwwwwkkkkwwwik
.klwpwwkkwwpwlk
kkklllllllllkkk
kbkkkkkkkkkkkkdk
.kbwwbbbbbbbbbdk
.kbbwcbbbbbbcbdk
..kdddddddddddk
...kkkkkkkkkkk
....klk....klk
....kkk....kkk`,
  "Echo Archive": `
..kkkkkkkkkkkk
.kvwwwwwwwwwwuk
.kvkkkkkkkkkkuk
.kvkwvvpvvpwkuk
.kvkwvwvwvvwkuk
.kvkkkkkkkkkkuk
.kvvvvvvvvvvvuk
.kvkkkuuuukkkuk
.kkwiwkkkkwiwkk
.kkikikvvkikikk
.kkwiwkkkkwiwkk
.kukkkvvvvkkkuk
.kuuuukkkkuuuuk
..kkkkkkkkkkkk`,
  "Ridge Cloud": `
......kkkk
.....kwwwwk
....kwwwwwik
..kkwwwwwwwkkk
.kwwwwwwwwwwwik
kwwwbwwwwwbwwilk
kwwbbbwwwbbbwilk
kwbbwwbwbwwbbilk
klbwlwbbwlwlbbdk
kdbllblbblblbbdk
.kbbbbbdbbbbbdk
..kkkkkkkkkkkk
..c...c...c
.c...c...c`,
  "Finch Compute": `
.......kk...k
......kyokkok
.....koyyyyyokk
....koywwkyook
....koywwkyoorr
.kkkoyyyyyyook
.korrooyyyywok
..kooyyoowwwwk
...krooyowwwik
....krrrwwiik
..kkrrrrookk
.korrykkkk
.kkkk.k..k
.....kk.kk`,
  "Orbit Notes": `
......kkkk
....kkvwwvkk..kk
...kvwvvvvvukkok
..kvwvvvvvuukok
..kwvvvvvuukook
.kvvvvvvvkooyk
.kvvukkkoyykk
.kvkkoyyykkvuk
.kkoyykkvvvvuk
koyykkvvvvuuk
kykkvvvuuuuuk
kk..kkuuuukk
......kkkk
..y.........y`,
  "Canal Labs": `
.....kkkkkk
....kwwwwilk
.....kwwilk
.....kwwilk
...c.kwwilk.c
....kwwwwilk
...kwwccwcilk
..kwccbbcccblk
.kwccbbbbbbbblk
.kcbwwwbbbbbbdk
.kbbbbbbwwwbbdk
.kdddbbbbbbbddk
..kkkkkkkkkkkk`,
  "Spruce Pay": `
......kkkk
....kkwyyykk
...kyyyooyyok
..kyyookkooyok
.kywookttkooyok
.kyyokttttkoyok
.kyyokgttgkoyok
.kyykgttttgkyok
.kyokggggggkyok
.kyyookggkooyok
..kooyykkyyook
...kooyyyyork
....kkorrrkk
......kkkk`,
  "Cherry Stack": `
.......kk..kkkk
......kggkktttk
......kkgtttgk
.....k..kkkkk
....k....k
...k......k
..kkk....kkkk
.kwwphkkkwwphk
kwwwphhkwwwphhk
kpphhhhkpphhhhhk
khkhkhhkhkhkhhhk
khhhhhhkhhhhhhrk
.khrrrkkhrrrrrk
..kkkk..kkkkkk`,
};

export function firmIcon(name) {
  return Object.hasOwn(marks, name) ? sprite(marks[name], "cr-firm") : "";
}
