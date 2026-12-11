# Конектор «Облік» для Claude

Невеликий сервер на Cloudflare Workers (безкоштовний тариф), через який Claude читає й змінює дані «Обліку» у Firebase.
Робочий застосунок (index.html, GitHub Pages) цей код не змінює.

## Що вміє Claude через конектор
- `oblik_my_day` — мій день: справи на дату й прострочені, завтра, що привезти на об'єкти, повідомлення працівників
- `oblik_find_sites`, `oblik_get_site` — пошук і картка об'єкта (приміщення, потреби, відкриті справи, фінанси)
- `oblik_list_people`, `oblik_list_tasks`, `oblik_finance_summary`, `oblik_query` — читання для аналізу
- `oblik_create_task`, `oblik_set_task_done` — справи
- `oblik_create_site`, `oblik_add_rooms` — нові об'єкти й заміри приміщень
- `oblik_add_accrual`, `oblik_add_payment`, `oblik_add_income`, `oblik_add_transfer` — нарахування, виплати й витрати, прихід (з податком ЄП, закриття об'єкта), взаємозалік — у тих самих форматах, що й застосунок
- `oblik_worker_balance`, `oblik_list_fin`, `oblik_edit_fin`, `oblik_delete_fin` — борги людям, записи, виправлення й видалення (з податком, обома частинами заліку й позначками видалення)
- `oblik_edit_task`, `oblik_delete_task` — зміна й видалення справ
- `oblik_edit_site`, `oblik_add_needs`, `oblik_set_need` — картка об'єкта і список «Потрібно»
- `oblik_save_person`, `oblik_save_partner` — люди й партнери
- `oblik_find_tools`, `oblik_move_tool` — пошук і передача інструменту (з історією переміщень)
- `oblik_update_record` — зміна інших записів (клієнти, ФОПи, тендери, КП, документи, повідомлення)

Кожна зміна пишеться в журнал змін застосунку (`log`, для общаку `duo_log`) і в `claude_log` / `duo_claude_log`. Общак на двох доступний лише адресам з DUO_EMAILS; назви об'єктів общаку не потрапляють у спільні колекції (інструмент, переміщення).

Видаляти Claude нічого не може. Фінансові записи — лише читання. Кожен запис Claude позначений `by: "claude"`,
а журнал дій лежить у `claude_log` (для общаку — `duo_claude_log`).

## Безпека
- Вхід у конектор — лише через Google; пускає тільки адреси з `ALLOWED_EMAILS`.
- Общак на двох (колекції `duo_*`) доступний лише адресам із `DUO_EMAILS`. Для інших конектор навіть не робить запитів до `duo_*`.
- Повернення після входу дозволене лише на claude.ai / claude.com.
- Сервісний ключ Firebase і всі адреси зберігаються як секрети в Cloudflare, не в репозиторії.

## Налаштування (один раз)
1. **Cloudflare:** безкоштовний акаунт → Workers & Pages → Create → Import a repository → `konsull1987-lab/oblik`,
   гілка `claude-connector`, коренева папка `claude-connector`. Після розгортання з'явиться адреса `https://oblik-claude.<ваш-піддомен>.workers.dev`.
2. **Вхід Google:** Google Cloud Console проєкту `oblik-instrumentu` → APIs & Services → Credentials → Create credentials →
   OAuth client ID → Web application. Authorized redirect URI: `https://oblik-claude.<ваш-піддомен>.workers.dev/callback`.
3. **Ключ Firebase:** Google Cloud Console → IAM & Admin → Service accounts → Create service account (`oblik-claude`),
   роль **Cloud Datastore User** → Keys → Add key → JSON.
4. **Секрети в Cloudflare** (Worker → Settings → Variables and Secrets, тип Secret):
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FIREBASE_SA_KEY` (увесь вміст JSON-файлу ключа),
   `ALLOWED_EMAILS` (ваша пошта), `DUO_EMAILS` (пошта Андрія і Сергія), за бажанням `OWNER_UID` (щоб Claude бачив ваші приватні справи).
5. **Claude:** Налаштування → Connectors → Add custom connector → адреса `https://oblik-claude.<ваш-піддомен>.workers.dev/mcp`.

## Розробка
```
npm install
npm run check   # перевірка типів
npm run build   # один файл dist/worker.js (можна вставити в редактор Cloudflare)
node test/test.mjs  # після build: перевірка входу й дій на тестових даних (див. коментар у файлі)
```

<!-- збірка Cloudflare: 2026-12-11 -->
