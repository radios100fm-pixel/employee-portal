import "server-only";
import fs from "node:fs";
import path from "node:path";

/** Public path of a station's logo (public/logos/<station>.svg|png|webp), or null. */
export function stationLogo(stationId: string): string | null {
  return ["svg", "png", "webp"]
    .map((ext) => `/logos/${stationId}.${ext}`)
    .find((f) => fs.existsSync(path.join(process.cwd(), "public", f))) ?? null;
}
