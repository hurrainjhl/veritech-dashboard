@import "tailwindcss";

/* Map theme variables to Tailwind color utilities: bg-app, bg-panel, border-line, text-ink ... */
@theme inline {
  --color-app: var(--app);
  --color-panel: var(--panel);
  --color-sunken: var(--sunken);
  --color-line: var(--line);
  --color-ink: var(--ink);
  --color-mute: var(--mute);
  --color-accent: var(--accent);
  --color-accent-ink: var(--accent-ink);
  --color-cyan: var(--cyan);
  --color-ok: var(--ok);
}

/* Dark (default) */
:root {
  --app: #020617;        /* slate-950 */
  --panel: #0b1220;
  --sunken: #0f172a;     /* slate-900 */
  --line: #1e293b;       /* slate-800 */
  --ink: #e2e8f0;
  --mute: #94a3b8;
  --accent: #ffd700;
  --accent-ink: #0a0a0a;
  --cyan: #22d3ee;
  --ok: #34d399;
}

[data-theme="light"] {
  --app: #f5f6f8;
  --panel: #ffffff;
  --sunken: #f1f3f6;
  --line: #e2e6ec;
  --ink: #0f172a;
  --mute: #64748b;
  --accent: #e8b800;
  --accent-ink: #111827;
  --cyan: #0891b2;
  --ok: #059669;
}

[data-theme="cyber"] {
  --app: #040909;
  --panel: #091312;
  --sunken: #0d1b1a;
  --line: #153a36;
  --ink: #d6f5ef;
  --mute: #7aa8a1;
  --accent: #ffd700;
  --accent-ink: #0a0a0a;
  --cyan: #2dd4bf;
  --ok: #4ade80;
}

html, body, #root { height: 100%; }
body {
  margin: 0;
  background: var(--app);
  color: var(--ink);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
