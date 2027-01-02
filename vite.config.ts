import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { registrationPreview } from "./build/registration-preview";
export default defineConfig(({ mode, command, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const services = {
    facsciences: env.VITE_BACKEND_FACSCIENCES,
    admin: env.VITE_BACKEND_ADMIN,
    preinscription: env.VITE_BACKEND_PREINSCRIPTION,
    webservices: env.VITE_BACKEND_WEBSERVICES,
  };
  // Production APIs may use relative paths; only the local server needs proxy targets.
  const proxy = command === "serve" && !isPreview ? Object.fromEntries(
    Object.entries(services).filter(([, target]) => target).map(([service, target]) => {
      const url = new URL(target);
      // Local APIs may listen on IPv4 only.
      if (url.hostname === "localhost") url.hostname = "127.0.0.1";
      const prefix = `/__api/${service}`;
      return [prefix, {
        target: url.origin + url.pathname.replace(/\/+$/, ""),
        changeOrigin: true,
        rewrite: (requestPath: string) => requestPath.slice(prefix.length),
      }];
    }),
  ) : {};

  return {
    build: {
      rollupOptions: {
        input: {
          index: path.resolve(__dirname, "index.html"),
          photo: path.resolve(__dirname, "registration-photo.html"),
        },
      },
    },
    plugins: [react(), tailwindcss(), registrationPreview(env.VITE_BACKEND_ADMIN || "/admin")],
    server: {
      host: "0.0.0.0",
      port: 5173,
      proxy,
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
