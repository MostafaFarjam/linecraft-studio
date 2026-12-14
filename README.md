# رد قلم

رابط وب فارسی و غیررسمی برای [baidu/Unlimited-SVG](https://github.com/baidu/Unlimited-SVG)، روی Cloudflare Workers.

**مدل روی کلودفلر اجرا نمی‌شود.** یک سرور GPU لازم است که vLLM را طبق README اصلی اجرا کند، با یک تفاوت: آن را با `--api-key YOUR_KEY` و پشت HTTPS (مثلاً Cloudflare Tunnel) در دسترس بگذارید.

## استقرار
```bash
npm install
npx wrangler login
npx wrangler deploy
npx wrangler secret put VLLM_BASE_URL   # مثل https://gpu.example.com/v1
npx wrangler secret put VLLM_API_KEY
npx wrangler secret put ACCESS_CODE     # رمزی که کاربران سایت وارد می‌کنند
```
یا در داشبورد: Workers & Pages ← Create ← Import a repository، سپس همین سه Secret را اضافه کنید.

بدون سرور GPU هم سایت بالا می‌آید و می‌توانید فایل SVG را باز، ویرایش و دانلود کنید.

مهندسی معکوس: [docs/REVERSE-ENGINEERING.md](docs/REVERSE-ENGINEERING.md)
