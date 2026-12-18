# Конектор «Облік» (Cloudflare Worker `oblik-claude`)

`index.js` — зібраний код воркера (знятий з Cloudflare 18.12.2026) + команди кошторисних норм
(`oblik_normy_find`, `oblik_norma`, `oblik_koshtorys`, вихідний код — `normy/tools/worker_normy.js`).
Секрети (GOOGLE_CLIENT_SECRET, FIREBASE_SA_KEY, TELEGRAM_BOT_TOKEN тощо) у коді не зберігаються — вони в Cloudflare.

Публікація: GitHub Actions «Конектор Облік → Cloudflare» (`.github/workflows/worker.yml`) при зміні `worker/**` або вручну.
Потрібні секрети репозиторію: `CLOUDFLARE_API_TOKEN` (шаблон «Edit Cloudflare Workers») і `CLOUDFLARE_ACCOUNT_ID`.
