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
- `oblik_edit_site`, `oblik_add_needs`, `oblik_set_need` — картка об'єкта і список «Потрібно»; місце об'єкта чи складу на карті (`lat`/`lon` або `maps_link`, межі `radius_m`, `clear_place`) — той самий `geo`, що ставить кнопка «📍 Я зараз на об'єкті» в застосунку
- 📍 Бот і геолокація (`src/geo.ts`): власник надсилає боту місце або вмикає «Транслювати геопозицію» — бот пише, що відкрито на об'єкті чи складі, де він зараз (справи об'єкта й ділянок, що привезти; на складі — що чекають об'єкти). Про той самий об'єкт — не частіше ніж раз на 3 год. Координати людини ніде не зберігаються (у KV лише id об'єкта, де людина зараз). Геопозицію працівників бот не бере. Вебхук сам додає `edited_message` (оновлення трансляції); виправлені тексти не обробляються вдруге
- `oblik_save_person`, `oblik_save_partner` — люди й партнери
- `oblik_find_tools`, `oblik_move_tool` — пошук і передача інструменту (з історією переміщень)
- `oblik_update_record` — зміна інших записів (клієнти, ФОПи, тендери, КП, документи, повідомлення)
- `oblik_prices` — прайс робіт (ціна замовнику і людям −40%) і матеріалів, пошук за словами (лише читання)
- `oblik_contacts_search` — пошук номера телефону в Google Контактах того, хто під'єднав конектор (лише читання; і збережені, і «Інші контакти»)
- `oblik_tg_status`, `oblik_tg_link`, `oblik_tg_send`, `oblik_tg_history`, `oblik_tg_unlink` — Telegram-бот фірми: персональне посилання для людини, надсилання (спершу показ тексту, потім `confirmed: true`), від'єднання. Отримувач без картки працівника (напр. людина, що веде таблицю обсягів): `oblik_tg_link` з `name` замість `person_id`, `duo_ok: true` — якщо їй можна бачити общак на двох (її відповіді тоді не йдуть у спільні «Від працівників», а зберігаються в `duo_tg_inbox`, яку бачать лише власники общаку). `oblik_tg_history` — листування з людиною: надіслане дослівно і її повідомлення боту (`only_new` — лише без відповіді); `oblik_tg_send` з `answers` позначає, на які повідомлення це відповідь
- Бот для власників (`src/ownerbot.ts`): власникам (role owner) бот сам одразу відповідає на прості питання — «мій день», «завтра», «борги», «борг <ім'я> [об'єкт]», «де <інструмент>», «об'єкт / ціни / договір <назва>», «допомога» — з тими самими правами, що в застосунку (общак — лише власникам общаку за DUO_EMAILS у картці). Задачі власники створюють прямо в боті (`src/ownertask.ts`): «створи задачу Жені привезти клей на Медион завтра о 9», «нагадай у п'ятницю …» (собі), «скасуй задачу» (прибрати щойно створену, 30 хв). Бот бере з тексту дату, час, активний об'єкт (після «на / в / з / по / об'єкт») і виконавця (за ім'ям, «Женя» = «Євген»); якщо збігів кілька — перепитує кнопками. Без виконавця — тому, хто написав; без дати — на сьогодні. Задача на об'єкт общаку йде в общак лише власникам общаку; Дмитро общаку не бачить. Задачі позначені `by: "tgbot"`. Решта повідомлень власників — окрема категорія `owner_msgs` (Дмитро) / `duo_owner_msgs` (власники общаку), не «Від працівників». `oblik_owner_msgs` — читати їх; відповідь — `oblik_tg_send` з `answers`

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

## Google Контакти (пошук номерів)
1. Google Cloud Console проєкту `oblik-instrumentu` → APIs & Services → Library → **People API** → Enable.
2. Claude → Налаштування → Плагіни → «Облік» → від'єднати й під'єднати знову; у вікні Google поставити галочку доступу до контактів.
   Вхід просить лише читання контактів (`contacts.readonly`, `contacts.other.readonly`) і офлайн-доступ; токен оновлення зберігається зашифрованим у сховищі входів.
3. Якщо Google показує «Додаток не перевірено» — «Додатково» → «Перейти до …» (це ваш власний додаток).
   Якщо OAuth-екран у режимі «Testing», Google скидає доступ до контактів раз на 7 днів — тоді краще перевести його в «In production» (Google Auth Platform → Audience → Publish app).

## Telegram-бот фірми
1. У Telegram відкрийте @BotFather → `/newbot` → назва і ім'я бота (закінчується на `bot`). Скопіюйте токен.
2. Cloudflare → Worker `oblik-claude` → Settings → Variables and Secrets → Add → тип Secret, назва `TELEGRAM_BOT_TOKEN`, значення — токен. Deploy.
3. Перший виклик `oblik_tg_status` чи `oblik_tg_link` сам підключає бота до адреси `…/tg` (з секретним заголовком).
4. Для кожної людини: `oblik_tg_link` → пересилаєте посилання → людина тисне «Старт». Прив'язки лежать у колекції `tg_chats`.
5. Відповіді людей боту падають у «Від працівників» (`inbox`, `src: "telegram"`). Об'єкти общаку на двох не надсилаються людям поза общаком.

## Розробка
```
npm install
npm run check   # перевірка типів
npm run build   # один файл dist/worker.js (можна вставити в редактор Cloudflare)
node test/test.mjs  # після build: перевірка входу й дій на тестових даних (див. коментар у файлі)
```

<!-- збірка Cloudflare: 2026-12-11 -->
