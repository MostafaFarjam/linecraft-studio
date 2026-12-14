# Linecraft

Turn images into editable SVG. Runs on Cloudflare Workers.

Features: image tracing (in browser, or optional AI model) and a full visual vector editor (SVG-Edit): shapes, path points, colors, text, layers, undo, zoom, SVG and PNG export.

## Deploy
Every push to `main` deploys through Cloudflare. To enable image tracing, run a GPU server with vLLM serving
[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) (HTTPS, `--api-key`), then add these Worker secrets:

- `VLLM_BASE_URL` (for example `https://gpu.example.com/v1`)
- `VLLM_API_KEY`
- `ACCESS_CODE` (what users type on the site)
