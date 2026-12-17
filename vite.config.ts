import { defineConfig, type PreviewServer, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

// Serve the same preview metadata on local invitation links as on Vercel.
function invitationRoute(server: ViteDevServer | PreviewServer) {
  server.middlewares.use((req, _res, next) => {
    req.url = req.url?.replace(/^\/invite\/?(?=\?|$)/, "/quiz.html");
    next();
  });
}

export default defineConfig({
  plugins: [react(), {
    name: "invitation-route",
    configureServer: invitationRoute,
    configurePreviewServer: invitationRoute,
  }],
  build: { rollupOptions: { input: ["index.html", "quiz.html"] } },
});
