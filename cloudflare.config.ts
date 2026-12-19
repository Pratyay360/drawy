import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/party/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "drawy",
    compatibilityDate: "2026-10-22",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint,
    workersDev: true,
    previewUrls: false,
    observability: {
      enabled: true,
    },
    env: {
      DB: bindings.d1({
        name: "drawy",
        id: "742b3269-aa91-4d1c-87e6-afaa50ac6664",
      }),
      FILES: bindings.r2({
        name: "drawy-assets",
      }),
      SESSION_SECRET: bindings.secret(),
      ASSETS: bindings.assets(),
    },
    exports: {
      EditorServer: exports.durableObject({
        storage: "sqlite",
      }),
      OccupancyServer: exports.durableObject({
        storage: "sqlite",
      }),
      ApiServer: exports.durableObject({
        storage: "sqlite",
      }),
    },
  },
});
