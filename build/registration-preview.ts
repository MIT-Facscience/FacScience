import { readFile } from "node:fs/promises";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { createServer, type Plugin, type ViteDevServer } from "vite";

const registrationPath = "/admission/inscription";
const previewFile = "admission/inscription.html";

function isRegistration(url = "") {
  return url.split("?")[0].replace(/\/+$/, "").toLowerCase() === registrationPath;
}

async function renderPreview(server: ViteDevServer) {
  const { renderRegistrationPreview } = await server.ssrLoadModule("/src/pages/inscription/prerender.tsx");
  return renderRegistrationPreview() as string;
}

export function registrationPreview(adminUrl?: string): Plugin {
  let root: string;

  async function withPreview(html: string, server: ViteDevServer, production: boolean) {
    const [markup, css] = await Promise.all([
      renderPreview(server),
      readFile(path.join(root, "src/pages/inscription/inscription-landing.css"), "utf8"),
    ]);
    const endpoint = production
      ? adminUrl && `${adminUrl.replace(/\/+$/, "")}/api/Settings/public-routes`
      : "/__api/admin/api/Settings/public-routes";
    // Start the public settings request during HTML parsing, in parallel with JS.
    const bootstrap = endpoint
      ? `<script>window.__facScienceAdmission=fetch(${JSON.stringify(endpoint.replaceAll("<", "%3C"))},{cache:"no-store"}).then(async r=>({ok:r.ok,status:r.status,data:r.ok?await r.json():null})).catch(()=>null)</script>`
      : "";
    let result = html
      .replace(/<div id="root"><\/div>/, `<div id="root">${markup}</div>`)
      .replace(/<title>.*?<\/title>/s, "<title>Inscription | Faculté des Sciences</title>");
    if (production) {
      // Critical styles below can paint before the rest of the site's CSS arrives.
      result = result.replace(/<link\b[^>]*rel="stylesheet"[^>]*>/g, tag =>
        `${tag.replace(/rel="stylesheet"/, `rel="stylesheet" media="print" data-registration-styles onload="this.media='all'" onerror="this.media='all'"`)}<noscript>${tag}</noscript>`,
      );
    }
    return result.replace("</head>", `<style data-registration-critical>
      @font-face{font-family:Outfit;font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/outfit-latin-wght-normal.woff2) format("woff2")}
      body{margin:0}
      ${css}
    </style>${bootstrap}</head>`);
  }

  return {
    name: "registration-preview",
    enforce: "post",
    configResolved(config) { root = config.root; },
    transformIndexHtml: {
      order: "post",
      async handler(html, context) {
        if (context.server && isRegistration(context.originalUrl ?? context.path)) {
          return withPreview(html, context.server, false);
        }
      },
    },
    configurePreviewServer(server) {
      server.middlewares.use((request, _response, next) => {
        if (isRegistration(request.url)) request.url = `/${previewFile}`;
        next();
      });
    },
    async generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset" || typeof index.source !== "string") {
        this.error("The registration preview requires index.html");
      }
      const renderer = await createServer({
        root,
        configFile: false,
        cacheDir: path.join(root, "node_modules/.vite-registration-prerender"),
        optimizeDeps: { noDiscovery: true },
        plugins: [react()],
        resolve: { alias: { "@": path.join(root, "src") } },
        server: { middlewareMode: true, watch: null, hmr: false },
        appType: "custom",
      });
      try {
        this.emitFile({ type: "asset", fileName: previewFile, source: await withPreview(index.source, renderer, true) });
      } finally {
        await renderer.close();
      }
    },
  };
}
