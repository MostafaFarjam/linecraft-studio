# Linecraft

Turn images into clean vectors, then shape every color, layer and point in your browser.

**Live site: [https://trace-svg-cloudflare.mostafa8farjam.workers.dev/](https://trace-svg-cloudflare.mostafa8farjam.workers.dev/)**

![Linecraft](docs/screenshot.png)

## What it does
- **Trace** an image to SVG with any number of colors (2 to 128). Presets for logos, illustrations, photos and line art, plus detail and smoothing controls. Runs in your browser, free, no setup.
- **Edit visually:** select, move, resize, flip and rotate shapes (drag the round handle, or use the step buttons); draw them filled, as an outline, or both; double-click a path to drag its points; draw with pen, pencil, line, rectangle, ellipse and text.
- **Text:** pick a font or upload your own (TTF, OTF, WOFF, WOFF2). Uploaded fonts are embedded in the exported SVG.
- **Layers:** every shape is listed. Select, hide, lock or delete it, and drag the ⋮⋮ handle (or press ↑ ↓) to change stacking order. Hidden layers are not exported.
- **Color tools:** see every color, recolor it, select all shapes of a color, or remove it. Drag a color up or down to restack all of its shapes at once. One click removes the background. Two erasers: the **part eraser** removes whole shapes you click or drag over, and the **brush eraser** paints holes with an adjustable size. The **tone remover** deletes only the dark or only the light colors in a part you click or an area you drag (with a live red preview and an adjustable strength). The **restore tool** does the opposite of all erasers: erased parts show up faded, and clicking or dragging over them brings them back. Erased parts stay out of the exported SVG.
- **Export** SVG (download or copy code) or PNG at 1×, 2× or 4×, transparent or white.
- **Workspace:** light and dark themes, optional grid, command palette (`Ctrl+K`), shortcut list (`?`), and a mobile layout with bottom sheets.

## Shortcuts
`V` select · `H` hand · `P` pen · `B` pencil · `L` line · `R` rectangle · `O` ellipse · `T` text · `E` part eraser · `X` brush eraser (`[` `]` change its size) · `C` tone remover · `U` restore · `Del` delete · `Ctrl+D` duplicate · `Ctrl+Z` undo · `Ctrl+K` commands · scroll to zoom · `Space` + drag to pan

## Deploy
Pushes to `main` deploy to Cloudflare Workers. Manual deploy: `npm install && npm run deploy`.

The optional **AI model** engine needs a GPU server running [Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) with vLLM (HTTPS, `--api-key`) and these Worker secrets: `VLLM_BASE_URL`, `VLLM_API_KEY`, `ACCESS_CODE`.

Uploaded SVG files are sanitized: scripts, event handlers and external links are removed.

## Credits
See [NOTICE.md](NOTICE.md).
