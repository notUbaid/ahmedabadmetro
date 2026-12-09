import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "0.0.0.0",
    port: 5000,
    allowedHosts: true,
  },
  plugins: [
    react(),
    VitePWA({
      // "prompt": a new deploy waits instead of taking over and reloading the page mid-use
      // (losing a planned route). UpdateBanner asks the user; otherwise it activates on the next
      // cold start. Old pages also keep their own precached lazy chunks until then.
      registerType: "prompt",
      injectRegister: null,
      manifest: {
        id: "/",
        name: "AhmMetro",
        short_name: "AhmMetro",
        description: "Real-time AhmMetro route planner with live train tracking",
        theme_color: "#0066CC",
        background_color: "#0f172a",
        display: "standalone",
        orientation: "any",
        scope: "/",
        start_url: "/",
        lang: "en-IN",
        dir: "ltr",
        categories: ["travel", "navigation", "transportation"],
        screenshots: [
          {
            src: "/og-image.png",
            sizes: "1200x630",
            type: "image/png",
            form_factor: "wide"
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            form_factor: "narrow"
          }
        ],
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        shortcuts: [
          {
            name: "Plan Route",
            short_name: "Route",
            description: "Plan your metro journey",
            url: "/?action=route",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
        ],
        file_handlers: [{ action: "/", accept: { "application/json": [".metro"] } }],
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        protocol_handlers: [{ protocol: "web+metro", url: "/?route=%s" }],
        prefer_related_applications: false,
        related_applications: [],
        share_target: { action: "/share", method: "GET", enctype: "application/x-www-form-urlencoded", params: { title: "title", text: "text", url: "url" } },
        iarc_rating_id: "e84b072d-71b3-4d3e-86ae-31a8ce4e53b7",
        widgets: [{ name: "Metro Route", description: "Quick route", tag: "metro-widget", ms_ac_filepath: "/" }],
        edge_side_panel: { preferred_width: 400 },
        note_taking: { new_note_url: "/" },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
      workbox: {
        // Control the page on first install (so runtime caching starts immediately). Updates still
        // wait for the user, because skipWaiting stays off in prompt mode.
        clientsClaim: true,
        globPatterns:["index.html", "assets/**/*.{js,css}", "*.{ico,png,svg,woff2,geojson,webmanifest}"],
        // Exclude social previews, SEO verification, and search crawler SSG HTML pages from offline precache
        globIgnores: [
          "**/og-image*",
          "**/feature-graphic*",
          "**/google*.html",
          "**/robots.txt",
          "**/sitemap.xml",
          "**/llms*.txt",
          "**/station/**",
          "**/line/**",
          "**/route/**",
          "**/airport/**",
          "**/fare/**",
          "**/fare-chart/**",
          "**/interchange/**",
          "**/map/**",
          "**/parking/**",
          "**/routes/**",
          "**/stations/**",
          "**/timings/**",
          "**/stadium/**",
          "**/gift-city/**",
          "**/live/**",
          "**/gandhinagar/**",
          "**/.well-known/**",
          "**/gu/**",
          "**/hi/**",
          "station/**",
          "line/**",
          "route/**",
          "airport/**",
          "fare/**",
          "fare-chart/**",
          "interchange/**",
          "map/**",
          "parking/**",
          "routes/**",
          "stations/**",
          "timings/**",
          "stadium/**",
          "gift-city/**",
          "live/**",
          "gandhinagar/**",
          "gu/**",
          "hi/**"
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api/, /^\/\.well-known/, /\/llms(-full)?\.txt$/],
        runtimeCaching: [
          {
            // Optional a/b/c subdomain: tiles now come from the single tile.openstreetmap.org host
            urlPattern: /^https:\/\/([a-c]\.)?tile\.openstreetmap\.org\//i,
            handler: "CacheFirst",
            options: {
              cacheName: "osm-tiles",
              expiration: {
                maxEntries: 2000,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/.*\.basemaps\.cartocdn\.com\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "carto-tiles",
              expiration: {
                maxEntries: 2000,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            // Workbox matches against the absolute URL — same-origin /api
            // requests must be matched as a substring, not anchored with ^.
            urlPattern: /\/api\/nominatim|^https:\/\/nominatim\.openstreetmap\.org\//i,
            handler: "NetworkFirst",
            options: {
              cacheName: "geocoding-cache",
              expiration: {
                maxEntries: 100,
                maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
              networkTimeoutSeconds: 5,
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
  resolve: {
    preserveSymlinks: true,
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  assetsInclude: ["**/*.geojson"],
  // Emit imported JSON (the 660 KB timetable) as JSON.parse("...") — V8 parses that much faster
  // than an equivalent object literal, which helps startup on low-end phones.
  json: { stringify: true },
  build: {
    modulePreload: {
      polyfill: false,
      resolveDependencies: (_filename, deps) =>
        deps.filter(
          (dep) =>
            !dep.includes('RoutePlanner') &&
            !dep.includes('FriendsJourneyViewer') &&
            !dep.includes('JoinRideDialog') &&
            !dep.includes('TipsDialog') &&
            !dep.includes('CommuteSetup') &&
            !dep.includes('TrainDetailsDialog') &&
            !dep.includes('LiveTrainTrackingDialog') &&
            !dep.includes('TransitGuideDrawer') &&
            !dep.includes('localPlaces') &&
            !dep.includes('NotFound')
        ),
    },
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom", "lucide-react"],
          leaflet: ["leaflet"],
          data: ["./src/data/metroData.ts", "./src/data/timetable.ts"],
        },
      },
    },
    chunkSizeWarningLimit: 600,
    sourcemap: false,
    minify: "terser",
    terserOptions: {
      compress: {
        pure_funcs: ["console.log", "console.info", "console.debug"],
        drop_debugger: true,
      },
    },
  },
  test: {
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['**/.git_corrupt/**', '**/node_modules/**', '**/node_modules_old*/**', '**/dist/**', '**/src/*corrupted*/**', '**/.{idea,git,cache,output,temp}/**'],
    testTimeout: 25000,
    hookTimeout: 25000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['api/**', 'node_modules/**', 'dist/**', 'public/**', '**/*.d.ts', '**/*.test.ts'],
    },
  },
}));
