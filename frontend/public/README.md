# Frontend Public Assets (`frontend/public`)

Static files served directly from the Vite root URL (`/`) without bundling.

## Files

| File | Description |
|---|---|
| `logo.png` | Raster VERITECH brand logo and page favicon referenced in `index.html`. |
| `logo.svg` | Vector VERITECH brand logo. |
| `service-worker.js` | Browser service worker offering opportunistic caching (up to 300 Carto Dark Matter map tiles); offline map coverage is not guaranteed. |

## Dependencies & Interactions

- Referenced by `frontend/index.html`, `BrandLogo.tsx`, and browser registration.
- No AI model runs here.

## Verification & Status

- Served by `npm run dev` and copied into `dist/` by `npm run build`.
- **Implementation status:** Active static assets.
- **Test status:** Build verified via `npm run build`; offline service-worker tile caching was not verified offline in a browser here.
