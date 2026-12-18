import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" keeps the built game working from any folder or static host.
export default defineConfig({ base: "./", plugins: [react()], server: { port: 5173 }, build: { chunkSizeWarningLimit: 2000 } });
