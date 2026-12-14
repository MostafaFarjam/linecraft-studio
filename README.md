# Linecraft

Turn images into editable SVG. Runs on Cloudflare Workers.

Features: free in-browser tracing (no setup), optional AI tracing, before/after comparison, code editor, optimizer, SVG and PNG export, clipboard paste.

## Deploy
Every push to `main` deploys through Cloudflare. To enable image tracing, run a GPU server with vLLM serving
[Unlimited-SVG](https://github.com/baidu/Unlimited-SVG) (HTTPS, `--api-key`), then add these Worker secrets:

- `VLLM_BASE_URL` (for example `https://gpu.example.com/v1`)
- `VLLM_API_KEY`
- `ACCESS_CODE` (what users type on the site)
