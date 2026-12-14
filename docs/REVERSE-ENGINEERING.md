# مهندسی معکوس baidu/Unlimited-SVG

## در مخزن اصلی چیست
فقط `README.md`، دو اسکریپت استنتاج (`infer_hf.py` و `infer_vllm.py`)، تصاویر `assets/` و مجوز MIT. کد آموزش یا وب‌سایت در آن نیست؛ وزن‌ها روی Hugging Face (`baidu/Unlimited-SVG`) هستند.

## مسیر پردازش
1. اصلاح چرخش EXIF و ترکیب پیکسل‌های شفاف روی سفید.
2. `ImageOps.pad` به ۲۰۴۸×۲۰۴۸ با حاشیه خاکستری (127)، بدون کاشی‌بندی.
3. پرامپت `<image> SVG:`
4. تولید با دمای ۰، `top_p=1`، `top_k=0`، `repetition_penalty=1`، حداکثر ۳۰۰۰۰ توکن.
5. استخراج اولین `<svg>…</svg>` و اعتبارسنجی XML.

## مدل (طبق README)
بر پایه DeepSeek-OCR؛ DeepEncoder تصویر را به ۱۰۲۴ توکن بینایی فشرده می‌کند و دیکودر MoE در هر توکن حدود ۰٫۵ میلیارد پارامتر فعال دارد. کل مدل حدود ۳ میلیارد پارامتر است.

## نکته‌های استقرار
- `infer_hf.py` به CUDA و BF16 نیاز دارد؛ اسکریپت vLLM اندازه پردازشگر تصویر را دستی روی ۲۰۴۸ و `CROP_MODE=False` تنظیم می‌کند (دستور آن در README اصلی است).
- روی Cloudflare Workers اجرا نمی‌شود؛ مدل باید روی یک سرور GPU باشد.

## نگاشت به این سایت
| اصل | اینجا |
|---|---|
| آماده‌سازی با Pillow | Canvas در مرورگر (`public/app.js`) |
| کلاینت OpenAI در `infer_vllm.py` | `src/worker.js` |
| `re.search` و `ElementTree` | `public/svg.js` و `DOMParser` |
