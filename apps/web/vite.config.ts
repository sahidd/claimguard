import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    {
      name: "claimguard-dev-csp",
      apply: "serve",
      transformIndexHtml(html) {
        // Vite's development refresh preamble and WebSocket need local access.
        return html.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
          .replace("style-src 'self';", "style-src 'self' 'unsafe-inline';")
          .replace("connect-src 'none';", "connect-src 'self';");
      },
    },
  ],
  // The entry includes the PDF worker source so the first import can run offline.
  build: { chunkSizeWarningLimit: 2200 },
});
