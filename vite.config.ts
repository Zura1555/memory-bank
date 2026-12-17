import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ mode }) => {
  const demo = mode === "development" && process.env.MEMORY_BANK_SOP_DEMO === "1";
  const demoState = ".cloudflare/anduin-sop";
  return {
    define: { "import.meta.env.VITE_SOP_DEMO": JSON.stringify(demo) },
    envDir: demo ? demoState : undefined,
    plugins: [react(), cloudflare(demo ? { remoteBindings: false, persistState: { path: demoState } } : {})],
    build: { outDir: "dist", emptyOutDir: true },
    server: { host: "127.0.0.1", port: 8787 },
  };
});
