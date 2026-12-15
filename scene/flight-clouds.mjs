// bake one tile of soft cloud density and skylight before packaging the game.
// bun scene/flight-clouds.mjs regenerates the volume. both channels tile in x/z.
const size = 128, layers = 16;
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

function noise(n, h, random) {
  const grid = Float32Array.from({ length: n * n * h }, () => random() - 0.5);
  const at = (x, z, y) => grid[(x % n) + n * ((z % n) + n * (y % h))];
  return (x, z, y) => {
    x *= n / size;
    z *= n / size;
    y *= h / layers;
    const i = Math.floor(x), j = Math.floor(z), k = Math.floor(y);
    const u = smooth(x - i), v = smooth(z - j);
    const slice = l => mix(
      mix(at(i, j, l), at(i + 1, j, l), u),
      mix(at(i, j + 1, l), at(i + 1, j + 1, l), u), v,
    );
    return mix(slice(k), slice(k + 1), smooth(y - k));
  };
}

export function cloudVolume() {
  let seed = 196994;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const weights = [0.34, 0.205, 0.178, 0.115, 0.079, 0.052];
  const fields = weights.map((_, i) => noise(4 << i, Math.max(1, (4 << i) / 8), random));
  const data = new Uint8Array(size * size * layers * 2);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      let light = 1;
      for (let y = layers - 1; y >= 0; y--) {
        const v = (y + 0.5) / layers * 2 - 1;
        let coverage = 0.07 - 0.41 * v * v;
        for (let i = 0; i < fields.length; i++) coverage += weights[i] * fields[i](x, z, y);
        const density = smooth(Math.max(0, Math.min(1, (coverage + 0.025) / 0.13)));
        const index = 2 * (x + size * (z + size * y));
        data[index] = Math.round(255 * density);
        data[index + 1] = Math.round(255 * light);
        light *= Math.exp(-density * 0.52);
      }
    }
  }
  return data;
}

if (import.meta.main) {
  const target = new URL("../deck/materials/flight-clouds.bin.gz", import.meta.url);
  // level 8 produces a smaller file than level 9 for this interleaved field.
  await Bun.write(target, Bun.gzipSync(cloudVolume(), { level: 8 }));
}
