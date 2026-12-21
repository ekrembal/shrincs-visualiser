import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type ProxyOptions } from "vite"

const isolateProxy: ProxyOptions["configure"] = (proxy) => {
  proxy.on("proxyReq", (request) => {
    for (const header of ["cookie", "authorization", "referer"]) {
      request.removeHeader(header)
    }
  })
  proxy.on("proxyRes", (response) => {
    delete response.headers["set-cookie"]
  })
}

export default defineConfig({
  server: {
    proxy: {
      "^/chain/(tx$|address/tb1z[a-z0-9]+/utxo$)": {
        target: "https://mempool.shrincsnet.com",
        changeOrigin: true,
        configure: isolateProxy,
        rewrite: (path) => path.replace("/chain/", "/api/"),
      },
      "^/faucet/(challenge|claim)$": {
        target: "https://faucet.shrincsnet.com",
        changeOrigin: true,
        configure: isolateProxy,
        rewrite: (path) => path.replace("/faucet/", "/api/"),
      },
    },
  },
  optimizeDeps: { include: ["@ui-sdk/react/agent"] },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
})
