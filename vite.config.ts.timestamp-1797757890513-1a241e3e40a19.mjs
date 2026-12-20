// vite.config.ts
import { defineConfig } from "file:///sessions/rcw-014tmfrrfc6qyjvqmraocvyu/mnt/RollerToolkit/node_modules/vite/dist/node/index.js";
import react from "file:///sessions/rcw-014tmfrrfc6qyjvqmraocvyu/mnt/RollerToolkit/node_modules/@vitejs/plugin-react/dist/index.js";
import path2 from "path";

// vite.dev-api.ts
import fs from "node:fs";
import path from "node:path";
import { loadEnv } from "file:///sessions/rcw-014tmfrrfc6qyjvqmraocvyu/mnt/RollerToolkit/node_modules/vite/dist/node/index.js";
function devApi() {
  return {
    name: "rollertoolkit-dev-api",
    apply: "serve",
    configureServer(server) {
      const env = loadEnv(server.config.mode, server.config.root, "");
      for (const [k, v] of Object.entries(env)) if (process.env[k] === void 0) process.env[k] = v;
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (!url.pathname.startsWith("/api/")) return next();
        const file = path.join(server.config.root, `${url.pathname.replace(/\/+$/, "")}.ts`);
        if (!file.startsWith(path.join(server.config.root, "api")) || path.basename(file).startsWith("_") || !fs.existsSync(file)) return next();
        try {
          await runFunction(server, file, req, res, url);
        } catch (err) {
          server.config.logger.error(`[dev-api] ${url.pathname}: ${err instanceof Error ? err.stack : err}`);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
          }
          res.end(JSON.stringify({ error: "Local function failed: see the terminal running npm run dev." }));
        }
      });
    }
  };
}
async function readBody(req) {
  if (req.method === "GET" || req.method === "HEAD") return void 0;
  const chunks = [];
  await new Promise((resolve, reject) => {
    req.on("data", (c) => chunks.push(typeof c === "string" ? Buffer.from(c) : c));
    req.on("end", () => resolve());
    req.on("error", reject);
  });
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return void 0;
  if (String(req.headers["content-type"] ?? "").includes("application/json")) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}
async function runFunction(server, file, req, res, url) {
  const mod = await server.ssrLoadModule(file);
  const handler = mod.default;
  if (typeof handler !== "function") throw new Error(`${path.basename(file)} has no default export`);
  const query = {};
  url.searchParams.forEach((v, k) => {
    const prev = query[k];
    query[k] = prev === void 0 ? v : Array.isArray(prev) ? prev.concat(v) : [prev, v];
  });
  const vreq = Object.assign(req, { query, body: await readBody(req), cookies: {} });
  const vres = Object.assign(res, {
    status(code) {
      res.statusCode = code;
      return vres;
    },
    json(body) {
      if (!res.getHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify(body));
      return vres;
    },
    send(body) {
      if (typeof body === "object" && body !== null && !Buffer.isBuffer(body)) return vres.json(body);
      res.end(body);
      return vres;
    }
  });
  await handler(vreq, vres);
}

// vite.config.ts
var __vite_injected_original_dirname = "/sessions/rcw-014tmfrrfc6qyjvqmraocvyu/mnt/RollerToolkit";
var vite_config_default = defineConfig({
  // devApi: runs the /api functions during `npm run dev` (fetch by name etc.)
  plugins: [react(), devApi()],
  resolve: {
    alias: {
      "@": path2.resolve(__vite_injected_original_dirname, "./src")
    }
  },
  server: {
    port: 5173
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
          supabase: ["@supabase/supabase-js"],
          motion: ["framer-motion"]
        }
      }
    }
  }
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcudHMiLCAidml0ZS5kZXYtYXBpLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTR0bWZycmZjNnF5anZxbXJhb2N2eXUvbW50L1JvbGxlclRvb2xraXRcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDE0dG1mcnJmYzZxeWp2cW1yYW9jdnl1L21udC9Sb2xsZXJUb29sa2l0L3ZpdGUuY29uZmlnLnRzXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ltcG9ydF9tZXRhX3VybCA9IFwiZmlsZTovLy9zZXNzaW9ucy9yY3ctMDE0dG1mcnJmYzZxeWp2cW1yYW9jdnl1L21udC9Sb2xsZXJUb29sa2l0L3ZpdGUuY29uZmlnLnRzXCI7aW1wb3J0IHsgZGVmaW5lQ29uZmlnIH0gZnJvbSAndml0ZSdcbmltcG9ydCByZWFjdCBmcm9tICdAdml0ZWpzL3BsdWdpbi1yZWFjdCdcbmltcG9ydCBwYXRoIGZyb20gJ3BhdGgnXG5pbXBvcnQgeyBkZXZBcGkgfSBmcm9tICcuL3ZpdGUuZGV2LWFwaSdcblxuZXhwb3J0IGRlZmF1bHQgZGVmaW5lQ29uZmlnKHtcbiAgLy8gZGV2QXBpOiBydW5zIHRoZSAvYXBpIGZ1bmN0aW9ucyBkdXJpbmcgYG5wbSBydW4gZGV2YCAoZmV0Y2ggYnkgbmFtZSBldGMuKVxuICBwbHVnaW5zOiBbcmVhY3QoKSwgZGV2QXBpKCldLFxuICByZXNvbHZlOiB7XG4gICAgYWxpYXM6IHtcbiAgICAgICdAJzogcGF0aC5yZXNvbHZlKF9fZGlybmFtZSwgJy4vc3JjJyksXG4gICAgfSxcbiAgfSxcbiAgc2VydmVyOiB7XG4gICAgcG9ydDogNTE3MyxcbiAgfSxcbiAgYnVpbGQ6IHtcbiAgICBvdXREaXI6ICdkaXN0JyxcbiAgICBzb3VyY2VtYXA6IGZhbHNlLFxuICAgIHJvbGx1cE9wdGlvbnM6IHtcbiAgICAgIG91dHB1dDoge1xuICAgICAgICBtYW51YWxDaHVua3M6IHtcbiAgICAgICAgICB2ZW5kb3I6IFsncmVhY3QnLCAncmVhY3QtZG9tJywgJ3JlYWN0LXJvdXRlci1kb20nXSxcbiAgICAgICAgICBzdXBhYmFzZTogWydAc3VwYWJhc2Uvc3VwYWJhc2UtanMnXSxcbiAgICAgICAgICBtb3Rpb246IFsnZnJhbWVyLW1vdGlvbiddLFxuICAgICAgICB9LFxuICAgICAgfSxcbiAgICB9LFxuICB9LFxufSlcbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTR0bWZycmZjNnF5anZxbXJhb2N2eXUvbW50L1JvbGxlclRvb2xraXRcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDE0dG1mcnJmYzZxeWp2cW1yYW9jdnl1L21udC9Sb2xsZXJUb29sa2l0L3ZpdGUuZGV2LWFwaS50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxNHRtZnJyZmM2cXlqdnFtcmFvY3Z5dS9tbnQvUm9sbGVyVG9vbGtpdC92aXRlLmRldi1hcGkudHNcIjtpbXBvcnQgZnMgZnJvbSAnbm9kZTpmcydcclxuaW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJ1xyXG5pbXBvcnQgdHlwZSB7IEluY29taW5nTWVzc2FnZSwgU2VydmVyUmVzcG9uc2UgfSBmcm9tICdub2RlOmh0dHAnXHJcbmltcG9ydCB7IGxvYWRFbnYsIHR5cGUgUGx1Z2luLCB0eXBlIFZpdGVEZXZTZXJ2ZXIgfSBmcm9tICd2aXRlJ1xyXG5cclxuLyoqXHJcbiAqIFJ1bnMgdGhlIFZlcmNlbCBmdW5jdGlvbnMgaW4gL2FwaSBkdXJpbmcgYG5wbSBydW4gZGV2YCwgc28gZmVhdHVyZXMgbGlrZVxyXG4gKiBcImZldGNoIGJ5IFJvbGxlckNvaW4gbmFtZVwiIHdvcmsgbG9jYWxseSBiZWZvcmUgZGVwbG95aW5nLlxyXG4gKlxyXG4gKiAvYXBpL3JvbGxlcmNvaW4vdXNlcj91c2VybmFtZT14ICBcdTIxOTIgIGRlZmF1bHQgZXhwb3J0IG9mIGFwaS9yb2xsZXJjb2luL3VzZXIudHMsIGNhbGxlZCB3aXRoXHJcbiAqIGEgc21hbGwgVmVyY2VsLXN0eWxlIHJlcS9yZXMgKHJlcS5xdWVyeSwgcmVxLmJvZHksIHJlcy5zdGF0dXMoKS5qc29uKCkpLlxyXG4gKiBEZXYgc2VydmVyIG9ubHk6IHRoZSBsaXZlIHNpdGUgc3RpbGwgdXNlcyBWZXJjZWwncyByZWFsIGZ1bmN0aW9ucy5cclxuICovXHJcbmV4cG9ydCBmdW5jdGlvbiBkZXZBcGkoKTogUGx1Z2luIHtcclxuICByZXR1cm4ge1xyXG4gICAgbmFtZTogJ3JvbGxlcnRvb2xraXQtZGV2LWFwaScsXHJcbiAgICBhcHBseTogJ3NlcnZlJyxcclxuICAgIGNvbmZpZ3VyZVNlcnZlcihzZXJ2ZXIpIHtcclxuICAgICAgLy8gRnVuY3Rpb25zIHJlYWQgc2VjcmV0cyBmcm9tIHByb2Nlc3MuZW52IChlLmcuIC5lbnYubG9jYWwpLCBsaWtlIG9uIFZlcmNlbFxyXG4gICAgICBjb25zdCBlbnYgPSBsb2FkRW52KHNlcnZlci5jb25maWcubW9kZSwgc2VydmVyLmNvbmZpZy5yb290LCAnJylcclxuICAgICAgZm9yIChjb25zdCBbaywgdl0gb2YgT2JqZWN0LmVudHJpZXMoZW52KSkgaWYgKHByb2Nlc3MuZW52W2tdID09PSB1bmRlZmluZWQpIHByb2Nlc3MuZW52W2tdID0gdlxyXG5cclxuICAgICAgc2VydmVyLm1pZGRsZXdhcmVzLnVzZShhc3luYyAocmVxLCByZXMsIG5leHQpID0+IHtcclxuICAgICAgICBjb25zdCB1cmwgPSBuZXcgVVJMKHJlcS51cmwgPz8gJy8nLCAnaHR0cDovL2xvY2FsaG9zdCcpXHJcbiAgICAgICAgaWYgKCF1cmwucGF0aG5hbWUuc3RhcnRzV2l0aCgnL2FwaS8nKSkgcmV0dXJuIG5leHQoKVxyXG4gICAgICAgIGNvbnN0IGZpbGUgPSBwYXRoLmpvaW4oc2VydmVyLmNvbmZpZy5yb290LCBgJHt1cmwucGF0aG5hbWUucmVwbGFjZSgvXFwvKyQvLCAnJyl9LnRzYClcclxuICAgICAgICAvLyBmaWxlcyBzdGFydGluZyB3aXRoIF8gYXJlIHNoYXJlZCBoZWxwZXJzLCBub3QgZW5kcG9pbnRzIChzYW1lIHJ1bGUgYXMgVmVyY2VsKVxyXG4gICAgICAgIGlmICghZmlsZS5zdGFydHNXaXRoKHBhdGguam9pbihzZXJ2ZXIuY29uZmlnLnJvb3QsICdhcGknKSkgfHwgcGF0aC5iYXNlbmFtZShmaWxlKS5zdGFydHNXaXRoKCdfJykgfHwgIWZzLmV4aXN0c1N5bmMoZmlsZSkpIHJldHVybiBuZXh0KClcclxuICAgICAgICB0cnkge1xyXG4gICAgICAgICAgYXdhaXQgcnVuRnVuY3Rpb24oc2VydmVyLCBmaWxlLCByZXEsIHJlcywgdXJsKVxyXG4gICAgICAgIH0gY2F0Y2ggKGVycikge1xyXG4gICAgICAgICAgc2VydmVyLmNvbmZpZy5sb2dnZXIuZXJyb3IoYFtkZXYtYXBpXSAke3VybC5wYXRobmFtZX06ICR7ZXJyIGluc3RhbmNlb2YgRXJyb3IgPyBlcnIuc3RhY2sgOiBlcnJ9YClcclxuICAgICAgICAgIGlmICghcmVzLmhlYWRlcnNTZW50KSB7XHJcbiAgICAgICAgICAgIHJlcy5zdGF0dXNDb2RlID0gNTAwXHJcbiAgICAgICAgICAgIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtVHlwZScsICdhcHBsaWNhdGlvbi9qc29uJylcclxuICAgICAgICAgIH1cclxuICAgICAgICAgIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoeyBlcnJvcjogJ0xvY2FsIGZ1bmN0aW9uIGZhaWxlZDogc2VlIHRoZSB0ZXJtaW5hbCBydW5uaW5nIG5wbSBydW4gZGV2LicgfSkpXHJcbiAgICAgICAgfVxyXG4gICAgICB9KVxyXG4gICAgfSxcclxuICB9XHJcbn1cclxuXHJcbmFzeW5jIGZ1bmN0aW9uIHJlYWRCb2R5KHJlcTogSW5jb21pbmdNZXNzYWdlKTogUHJvbWlzZTx1bmtub3duPiB7XHJcbiAgaWYgKHJlcS5tZXRob2QgPT09ICdHRVQnIHx8IHJlcS5tZXRob2QgPT09ICdIRUFEJykgcmV0dXJuIHVuZGVmaW5lZFxyXG4gIGNvbnN0IGNodW5rczogQnVmZmVyW10gPSBbXVxyXG4gIGF3YWl0IG5ldyBQcm9taXNlPHZvaWQ+KChyZXNvbHZlLCByZWplY3QpID0+IHtcclxuICAgIHJlcS5vbignZGF0YScsIChjOiBCdWZmZXIgfCBzdHJpbmcpID0+IGNodW5rcy5wdXNoKHR5cGVvZiBjID09PSAnc3RyaW5nJyA/IEJ1ZmZlci5mcm9tKGMpIDogYykpXHJcbiAgICByZXEub24oJ2VuZCcsICgpID0+IHJlc29sdmUoKSlcclxuICAgIHJlcS5vbignZXJyb3InLCByZWplY3QpXHJcbiAgfSlcclxuICBjb25zdCByYXcgPSBCdWZmZXIuY29uY2F0KGNodW5rcykudG9TdHJpbmcoJ3V0ZjgnKVxyXG4gIGlmICghcmF3KSByZXR1cm4gdW5kZWZpbmVkXHJcbiAgaWYgKFN0cmluZyhyZXEuaGVhZGVyc1snY29udGVudC10eXBlJ10gPz8gJycpLmluY2x1ZGVzKCdhcHBsaWNhdGlvbi9qc29uJykpIHtcclxuICAgIHRyeSB7IHJldHVybiBKU09OLnBhcnNlKHJhdykgfSBjYXRjaCB7IHJldHVybiByYXcgfVxyXG4gIH1cclxuICByZXR1cm4gcmF3XHJcbn1cclxuXHJcbmFzeW5jIGZ1bmN0aW9uIHJ1bkZ1bmN0aW9uKHNlcnZlcjogVml0ZURldlNlcnZlciwgZmlsZTogc3RyaW5nLCByZXE6IEluY29taW5nTWVzc2FnZSwgcmVzOiBTZXJ2ZXJSZXNwb25zZSwgdXJsOiBVUkwpIHtcclxuICAvLyBzc3JMb2FkTW9kdWxlIGNvbXBpbGVzIHRoZSBUeXBlU2NyaXB0IGFuZCBwaWNrcyB1cCBlZGl0cyB3aXRob3V0IGEgcmVzdGFydFxyXG4gIGNvbnN0IG1vZCA9IGF3YWl0IHNlcnZlci5zc3JMb2FkTW9kdWxlKGZpbGUpXHJcbiAgY29uc3QgaGFuZGxlciA9IG1vZC5kZWZhdWx0IGFzIChyZXE6IHVua25vd24sIHJlczogdW5rbm93bikgPT4gdW5rbm93blxyXG4gIGlmICh0eXBlb2YgaGFuZGxlciAhPT0gJ2Z1bmN0aW9uJykgdGhyb3cgbmV3IEVycm9yKGAke3BhdGguYmFzZW5hbWUoZmlsZSl9IGhhcyBubyBkZWZhdWx0IGV4cG9ydGApXHJcblxyXG4gIGNvbnN0IHF1ZXJ5OiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmcgfCBzdHJpbmdbXT4gPSB7fVxyXG4gIHVybC5zZWFyY2hQYXJhbXMuZm9yRWFjaCgodiwgaykgPT4ge1xyXG4gICAgY29uc3QgcHJldiA9IHF1ZXJ5W2tdXHJcbiAgICBxdWVyeVtrXSA9IHByZXYgPT09IHVuZGVmaW5lZCA/IHYgOiBBcnJheS5pc0FycmF5KHByZXYpID8gcHJldi5jb25jYXQodikgOiBbcHJldiwgdl1cclxuICB9KVxyXG4gIGNvbnN0IHZyZXEgPSBPYmplY3QuYXNzaWduKHJlcSwgeyBxdWVyeSwgYm9keTogYXdhaXQgcmVhZEJvZHkocmVxKSwgY29va2llczoge30gfSlcclxuICBjb25zdCB2cmVzID0gT2JqZWN0LmFzc2lnbihyZXMsIHtcclxuICAgIHN0YXR1cyhjb2RlOiBudW1iZXIpIHsgcmVzLnN0YXR1c0NvZGUgPSBjb2RlOyByZXR1cm4gdnJlcyB9LFxyXG4gICAganNvbihib2R5OiB1bmtub3duKSB7XHJcbiAgICAgIGlmICghcmVzLmdldEhlYWRlcignQ29udGVudC1UeXBlJykpIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtVHlwZScsICdhcHBsaWNhdGlvbi9qc29uOyBjaGFyc2V0PXV0Zi04JylcclxuICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeShib2R5KSlcclxuICAgICAgcmV0dXJuIHZyZXNcclxuICAgIH0sXHJcbiAgICBzZW5kKGJvZHk6IHVua25vd24pIHtcclxuICAgICAgaWYgKHR5cGVvZiBib2R5ID09PSAnb2JqZWN0JyAmJiBib2R5ICE9PSBudWxsICYmICFCdWZmZXIuaXNCdWZmZXIoYm9keSkpIHJldHVybiB2cmVzLmpzb24oYm9keSlcclxuICAgICAgcmVzLmVuZChib2R5IGFzIHN0cmluZyB8IEJ1ZmZlcilcclxuICAgICAgcmV0dXJuIHZyZXNcclxuICAgIH0sXHJcbiAgfSlcclxuICBhd2FpdCBoYW5kbGVyKHZyZXEsIHZyZXMpXHJcbn1cclxuIl0sCiAgIm1hcHBpbmdzIjogIjtBQUEwVixTQUFTLG9CQUFvQjtBQUN2WCxPQUFPLFdBQVc7QUFDbEIsT0FBT0EsV0FBVTs7O0FDRjJVLE9BQU8sUUFBUTtBQUMzVyxPQUFPLFVBQVU7QUFFakIsU0FBUyxlQUFnRDtBQVVsRCxTQUFTLFNBQWlCO0FBQy9CLFNBQU87QUFBQSxJQUNMLE1BQU07QUFBQSxJQUNOLE9BQU87QUFBQSxJQUNQLGdCQUFnQixRQUFRO0FBRXRCLFlBQU0sTUFBTSxRQUFRLE9BQU8sT0FBTyxNQUFNLE9BQU8sT0FBTyxNQUFNLEVBQUU7QUFDOUQsaUJBQVcsQ0FBQyxHQUFHLENBQUMsS0FBSyxPQUFPLFFBQVEsR0FBRyxFQUFHLEtBQUksUUFBUSxJQUFJLENBQUMsTUFBTSxPQUFXLFNBQVEsSUFBSSxDQUFDLElBQUk7QUFFN0YsYUFBTyxZQUFZLElBQUksT0FBTyxLQUFLLEtBQUssU0FBUztBQUMvQyxjQUFNLE1BQU0sSUFBSSxJQUFJLElBQUksT0FBTyxLQUFLLGtCQUFrQjtBQUN0RCxZQUFJLENBQUMsSUFBSSxTQUFTLFdBQVcsT0FBTyxFQUFHLFFBQU8sS0FBSztBQUNuRCxjQUFNLE9BQU8sS0FBSyxLQUFLLE9BQU8sT0FBTyxNQUFNLEdBQUcsSUFBSSxTQUFTLFFBQVEsUUFBUSxFQUFFLENBQUMsS0FBSztBQUVuRixZQUFJLENBQUMsS0FBSyxXQUFXLEtBQUssS0FBSyxPQUFPLE9BQU8sTUFBTSxLQUFLLENBQUMsS0FBSyxLQUFLLFNBQVMsSUFBSSxFQUFFLFdBQVcsR0FBRyxLQUFLLENBQUMsR0FBRyxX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
