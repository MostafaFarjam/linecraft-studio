# Linecraft

Turn images into clean vectors, then shape every color, shape and point in your browser.

**Live site: [https://trace-svg-cloudflare.mostafa8farjam.workers.dev/](https://trace-svg-cloudflare.mostafa8farjam.workers.dev/)**

![Linecraft](docs/screenshot.png)

## What it does
- **Trace** an image to SVG with any number of colors from 2 to 128. Runs in your browser, free, no setup.
- **Edit visually:** select, move and resize shapes; double-click a path to drag its points; draw with pen, pencil, line, rectangle, ellipse and text.
- **Color tools:** every color in the drawing is listed. Recolor it, remove it with one click, or erase just the parts you click or drag over with the eraser tool. A slider groups similar shades.
- **Compare** the vector with the original, undo and redo, zoom, and export SVG or PNG (transparent where you erased).

## Shortcuts
`V` select · `H` hand · `P` pen · `B` pencil · `L` line · `R` rectangle · `O` ellipse · `T` text · `E` eraser · `Del` delete · `Ctrl+D` duplicate · `Ctrl+Z` undo · scroll to zoom · `Space` + drag to pan

## Deploy
Pushes to `main` deploy to Cloudflare Workers. Manual deploy: `npm install && npm run deploy`.

The optional **AI model** engine needs a GPU server running [Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) with vLLM (HTTPS, `--api-key`) and these Worker secrets: `VLLM_BASE_URL`, `VLLM_API_KEY`, `ACCESS_CODE`.

Uploaded SVG files are sanitized: scripts, event handlers and external links are removed.

## Credits
See [NOTICE.md](NOTICE.md).
