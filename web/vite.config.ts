
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defaultClientConditions, defineConfig } from "vite";
import type { Plugin } from "vite";

/**
 * Tells index.html the file name of the map's chunk (PLAN.md 9.10). The app loads the map after
 * it has started, which puts one more round trip between the first paint and the live globe. The
 * page's own script asks for the chunk as soon as it knows the route needs it, so it downloads
 * beside the app. In the dev server there is no chunk and the placeholder becomes empty.
 */
function nameGlobeChunk(): Plugin {
  return {
    name: "orbyt-name-globe-chunk",
    transformIndexHtml: {
      order: "post",
      handler(html, context) {
        const chunk = Object.values(context.bundle ?? {}).find(
          (file) => file.type === "chunk" && file.name === "Globe",
        );
        return html.replace("__GLOBE_CHUNK__", chunk ? `/${chunk.fileName}` : "");
      },
    },
  };
}

/** Optional parts of jsPDF that the site report does not use, see src/report/notInstalled.ts. */
const JSPDF_ADD_ONS = /^(html2canvas|dompurify|canvg)$/;

/**
 * deck.gl's TileLayer draws GeoJSON unless it is told how to draw a tile, so its file pulls in
 * the text, path, polygon and icon layers. The one tile layer here always says how
 * (no2Glow.ts), so the default is left out of the build. In another deck.gl version the line may
 * read differently: then nothing is replaced and the layers are simply in the build again.
 */
function dropGeoJsonDefault(): Plugin {
  const line = /import \{ GeoJsonLayer \} from ['"]@deck\.gl\/layers['"];/;
  return {
    name: "orbyt-drop-geojson-default",
    transform: {
      filter: { id: /@deck\.gl\/geo-layers\/.*tile-layer\.js$/ },
      handler: (code) => (line.test(code) ? { code: code.replace(line, "const GeoJsonLayer = null;"), map: null } : null),
    },
  };
}

export default defineConfig({
  resolve: {
    alias: [{ find: JSPDF_ADD_ONS, replacement: fileURLToPath(new URL("./src/report/notInstalled.ts", import.meta.url)) }],
    // deck.gl and luma.gl offer a build without their WebGPU shaders. The site only uses WebGL.
    conditions: ["visgl:webgl-only", ...defaultClientConditions],
  },
  plugins: [react(), tailwindcss(), nameGlobeChunk(), dropGeoJsonDefault()],
  // The licence texts of the packages in the bundle. MIT and BSD ask for them to travel with it.
  build: { license: { fileName: "software-licences.txt" } },
});
