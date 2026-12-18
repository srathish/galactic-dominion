# Desktop packaging

Not done. The game is a static site after `npm run build`, so either of these would wrap it:

- **Tauri**: small binaries, uses the system web view. Add `src-tauri`, point `distDir` at `dist`, run `tauri build`.
- **Electron**: larger, bundles Chromium, so graphics behave the same everywhere. Load `dist/index.html` in a `BrowserWindow`.

Saves use IndexedDB and need no change. Neither wrapper has been set up or tested here.

## Accessibility, as it stands

- Every control is a real button, select or input with a visible focus ring and a text label.
- Shortages and warnings are stated in words, not only in colour.
- A larger-text setting and a low-detail setting are in the settings menu. Reduced-motion preferences disable interface animations.
- The 3D map itself cannot be operated by keyboard alone or by a screen reader. Cities, worlds and ships can be reached through the panels, but tile selection needs a pointer.
