# Linecraft Studio

Turn images into editable vectors, then shape them visually in your browser.

![Linecraft Studio](docs/screenshot.png)

## Features
- **Trace images** to SVG with any number of colors from 2 to 128. Runs in your browser, free, no setup.
- **Color tools:** see every color in the drawing, recolor it, remove it, or click a shape to erase its color.
- **Visual editor:** move and resize shapes, drag path points, draw, add text, use layers, zoom and undo.
- **Export** as SVG or PNG.

## How to use
1. Drop, paste or choose an image.
2. Set the number of colors and press **Re-trace image** if you want more or less detail.
3. Remove unwanted colors (for example a white background), edit shapes, and export.

## Deploy
Pushes to `main` deploy to Cloudflare Workers. Manual deploy: `npm install && npm run deploy`.

The optional **AI model** engine needs a GPU server running
[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) with vLLM (HTTPS, `--api-key`) and these Worker secrets:
`VLLM_BASE_URL`, `VLLM_API_KEY`, `ACCESS_CODE`.

## Credits
See [NOTICE.md](NOTICE.md).
