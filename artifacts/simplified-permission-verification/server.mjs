import { createServer } from "../../Front-End/node_modules/vite/dist/node/index.js";
import { fileURLToPath } from "node:url";
const fixture = fileURLToPath(new URL("./preview.jsx", import.meta.url));
const server = await createServer({
  root: fileURLToPath(new URL("../../Front-End", import.meta.url)),
  server: { host: "127.0.0.1", port: 5189, strictPort: true, hmr: false, fs: { allow: [fileURLToPath(new URL("../../", import.meta.url))] } },
  plugins: [{ name: "permission-preview", resolveId(id) { if (id === "/__permission-preview.jsx") return fixture; }, configureServer(vite) {
    vite.middlewares.use(async (req, res, next) => {
      if (!req.headers.accept?.includes("text/html")) return next();
      const html = await vite.transformIndexHtml(req.url, '<!doctype html><html><head><title>Permission verification fixture</title><meta name="viewport" content="width=device-width, initial-scale=1" /></head><body><div id="root"></div><script type="module" src="/__permission-preview.jsx"></script></body></html>');
      res.setHeader("Content-Type", "text/html"); res.end(html);
    });
  } }],
});
await server.listen();
console.log("Permission verification fixture: http://127.0.0.1:5189/__permission-editor");
