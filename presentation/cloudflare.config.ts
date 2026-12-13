import { bindings, defineConfig } from "cf/config";

export default defineConfig(({ mode }) => ({
  accountId: "6d5eb3fa868f53e83e13401577cdfc01",
  worker: {
    name: "memory-bank-deck",
    compatibilityDate: "2026-10-06",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "src/worker.ts",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      AI: bindings.ai({ dev: { remote: true } }),
    },
    observability: { enabled: true },
  },
}));
