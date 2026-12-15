import { expect, test } from "bun:test";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const survey = await Bun.file(new URL("../deck/region.json", import.meta.url)).json();

for (const [name, suffix, metres, bytes] of [
  ["desktop", "", 8, 4_272_630],
  ["phone", "-mobile", 24, 536_232],
]) {
  test(`the ${name} flight map keeps island detail within the original texture and download budgets`, async () => {
    const tiles = [0, 1].map(i => fileURLToPath(new URL(`../deck/region-${i}${suffix}.webp`, import.meta.url)));
    expect(tiles.reduce((sum, path) => sum + Bun.file(path).size, 0)).toBeLessThanOrEqual(bytes);
    const width = survey.width * survey.step / (2 * metres);
    const height = survey.height * survey.step / metres;
    for (const path of tiles) {
      expect(await sharp(path).metadata()).toMatchObject({ width, height, hasAlpha: true });
    }

    // sample the east tile in the same south/west coordinates as the flight chart.
    const pixels = await sharp(tiles[1]).raw().toBuffer();
    function offset(x, z) {
      const u = Math.floor((survey.west - z) / metres) - width;
      const v = Math.floor((x - survey.north) / metres);
      return (v * width + u) * 4;
    }
    for (const [x, z] of [[0, 0], [2800, 2100], [1275, 378]]) {
      expect(pixels[offset(x, z) + 3]).toBe(0); // downtown, lake, billy bishop runway
    }
    expect(pixels[offset(1960, 380) + 3]).toBe(255);

    // the woods south of the airfield used to have the same flat fill as the east end.
    function averageGreen(south, west) {
      let sum = 0, count = 0;
      for (let x = south; x < south + 480; x += metres) {
        for (let z = west; z > west - 480; z -= metres) {
          const index = offset(x, z);
          if (pixels[index + 3] < 192) continue;
          sum += pixels[index + 1];
          count++;
        }
      }
      expect(count).toBeGreaterThan(0);
      return sum / count;
    }
    expect(averageGreen(1712, 504)).toBeLessThan(averageGreen(848, -2760) - 12);
  });
}
