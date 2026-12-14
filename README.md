# The Daily Pulse — Global & AI News Dashboard

A small local web app for recent world, India, AI, business, science, geopolitics, sports, and entertainment headlines.
It has a **React + TypeScript** frontend (Vite) and a small **FastAPI** backend, plus optional user accounts
(log in, sign up, a profile page, a settings page, and a personalized **For you** page) powered by **Supabase**. It
was converted from the original single-file Streamlit app.

## Why React

React fits this app well:

- **Right-sized:** the app is one dashboard view (sidebar filters, topic search, and a story carousel), reused for
  the **For you** page, plus small log in, sign-up, profile, and settings pages, and React + Vite (with React Router
  for the pages) delivers it with very little boilerplate.
- **Small and fast:** about 87 KB of gzipped JavaScript to show the headlines, with instant hot reload in
  development. The Supabase client (about 56 KB more) loads separately, and only when accounts are set up.
- **Natural port from Streamlit:** widgets become controlled components, `st.session_state` becomes `useState`, and
  Streamlit's script reruns become React re-renders.
- **Ecosystem:** for example, `react-markdown` safely renders AI-written Markdown such as Ask AI's answers, replacing
  `st.markdown`.

## Architecture

```text
Browser ── React app (web/) ──/api──▶ FastAPI (api/) ──▶ Publishers' RSS feeds (Google News RSS as backup)
                 │                                  ├──▶ NVIDIA API (optional Ask AI answers)
                 │                                  ├──▶ EmailJS (optional briefing emails) and Supabase (who they go to)
                 │                                  └──▶ OpenAI API (optional AI briefing)
                 └────────────────────────────────────▶ Supabase (optional accounts and profiles)
```

The Python data logic from the Streamlit app now runs as a JSON API. A backend is still needed because browsers
cannot read most news feeds directly (they do not allow cross-origin requests), and it keeps the shared
10-minute cache and backup headlines on the server.

Accounts are optional, and the browser talks to Supabase directly: Supabase Auth handles sign-up, log in, and
sessions, and a `profiles` table stores each user's profile. Row Level Security lets each user read and change only
their own profile, so the FastAPI backend never handles passwords and stores no profile data. The **For you** page
sends it only the interests it needs (sections, followed topics, city, and what to leave out) with each request.

- **Development:** the Vite dev server (port 5173) serves the UI and forwards `/api` requests to FastAPI (port 8000).
- **Production:** `npm run build` writes the UI to `web/dist`, and FastAPI serves it, so one process on port 8000
  hosts both the UI and the API. App pages such as `/login` get the UI's `index.html`, so reloading any page works.

## Project structure

```text
.
├── api/                          FastAPI backend (Python)
│   ├── main.py                   App, routes, and hosting of the built UI (web/dist)
│   ├── news.py                   Publisher and Google News feeds, 10-minute cache, fallback, coverage for story summaries
│   ├── summarizer.py             Text clean-up and the multi-source story summarizer
│   ├── recommendations.py        The For you feed: a reader's sections, followed topics, and city combined into one list
│   ├── ask.py                    Ask AI: answers questions about an article with an NVIDIA model
│   ├── translation.py            Hindi and Telugu translations of stories and Ask AI answers, with an NVIDIA model
│   ├── email_delivery.py         Briefing emails through EmailJS (or Resend): on request, and daily while the server runs
│   ├── briefing.py               Optional OpenAI briefing
│   ├── models.py                 Request/response schemas (camelCase JSON)
│   └── fallback_headlines.json   Backup headlines used when the live feed is unavailable
├── supabase/
│   └── migrations/               SQL for the profiles table (with preferences), its access rules, and the sign-up trigger
├── web/                          React + TypeScript frontend (Vite)
│   ├── .env.example              Template for web/.env.local (Supabase URL and publishable key)
│   ├── src/
│   │   ├── main.tsx              Entry point: router, auth provider, and briefing menu provider
│   │   ├── App.tsx               Navigation bar and page routes
│   │   ├── pages/                NewsPage (headlines dashboard), RecommendationsPage (For you), AuthPage (log in, sign up), ProfilePage, SettingsPage, WelcomePage (reading preferences), BriefingPage (Your Briefing, its email button, and the preview)
│   │   ├── components/           NavBar, ProfileMenu, AuthProvider, BriefingMenuProvider, AccountPage, Sidebar, StoryCarousel, AskAi, BriefingPanel, EmailBriefingButton, Status
│   │   ├── api.ts                Typed client for the /api endpoints
│   │   ├── filters.ts            Sidebar filter options, kept across page reloads in session storage
│   │   ├── supabase.ts           Supabase client and profile queries
│   │   ├── auth.ts               Auth context and hook (session and profile state)
│   │   ├── briefingMenu.ts       Context for the phone menu that holds a page's settings (headlines and For you)
│   │   ├── database.types.ts     Types for the Supabase tables
│   │   ├── types.ts              API response types
│   │   └── index.css             Dark theme (ported from the Streamlit custom CSS)
│   └── vite.config.ts            Dev server and /api proxy
├── .env.example                  Template for .env: the API server's own settings, such as the email service's keys
└── requirements.txt              Python dependencies
```

## Prerequisites

- Python 3.10 or newer
- Node.js 22.22 or newer (required by React Router)
- Optional: a free [Supabase](https://supabase.com) project, for user accounts
- Optional: a free NVIDIA API key from [build.nvidia.com](https://build.nvidia.com), for Ask AI

## Run it (development)

Terminal 1, the API (start this first):

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
python scripts/dev_api.py --port 8000
```

Terminal 2, the React app:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:5173. UI changes hot-reload, and `scripts/dev_api.py` restarts the API whenever a file in
`api/` or the `.env` settings file changes. Stop either server with Ctrl+C. (The script runs uvicorn and restarts it by
ending its process, because `uvicorn --reload` on Windows can hang when the server has no console of its own, leaving
the old code running.)

If `.venv` and `web/node_modules` already exist, skip the setup commands: activate the virtual environment, then run
only `python scripts/dev_api.py` and `npm run dev`.

## Set up accounts (Supabase)

Headlines work without this step. Until it is done, the **Log in** and **Sign up** pages explain that accounts are
not set up yet. To turn accounts on:

1. Create a free project in the [Supabase dashboard](https://supabase.com/dashboard).
2. Open the project's **SQL Editor**, paste the contents of
   [`supabase/migrations/20261113141500_create_profiles.sql`](supabase/migrations/20261113141500_create_profiles.sql),
   and click **Run**. It creates the `profiles` table, protects it with Row Level Security, and adds a trigger that
   creates a profile for every new user. (With the Supabase CLI, `supabase db push` applies the same file.)
   Then run
   [`supabase/migrations/20261119170000_add_profile_preferences.sql`](supabase/migrations/20261119170000_add_profile_preferences.sql)
   the same way: it adds the `preferences` column that the welcome page saves to.
   Finally, run [`supabase/migrations/20261127100000_create_saved_stories.sql`](supabase/migrations/20261127100000_create_saved_stories.sql)
   to enable private, account-backed bookmarks. Existing projects also need this migration for saved stories to work.
   Signed-in readers can choose **Read later** on a story and find it under **Watch Later** in the account menu.
   Run [`supabase/migrations/20261202100000_story_feedback.sql`](supabase/migrations/20261202100000_story_feedback.sql)
   to enable private, account-backed recommendation feedback.
   To enable account deletion, also run
   [`supabase/migrations/20261127110000_delete_own_account.sql`](supabase/migrations/20261127110000_delete_own_account.sql).
   The signed-in reader can then permanently delete their own account from their profile; the profile and saved
   stories are deleted with it.
   SQL Editor runs do not automatically record migrations in the CLI migration history. Before using
   `supabase db push` on a project configured manually, reconcile its migration history to avoid rerunning them.
3. In **Authentication → URL Configuration**, set **Site URL** to `http://localhost:5173`, and add
   `http://localhost:5173/**` and `http://localhost:8000/**` to **Redirect URLs**. Confirmation emails link back to
   the app through these addresses.
4. Copy `web/.env.example` to `web/.env.local` (git ignores it) and fill in the project URL and publishable key
   from the project's **Connect** dialog or **Project Settings → API Keys**:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

   The publishable key (or the legacy `anon` key) is designed to be used in browsers: Row Level Security protects
   the data. Never put the secret or `service_role` key in the frontend.
5. Restart `npm run dev`. Vite reads `.env.local` only when it starts.

To require email verification, enable **Confirm email** under **Authentication → Sign In / Providers → Email** in
Supabase. The server-side setting is what enforces verification; the app cannot enforce it by itself. After sign-up,
readers see a check-your-email screen and can request another confirmation link. The link opens `/welcome` after
confirmation. While the app runs on `localhost`, that link opens only on the same computer, and the check-your-email
screen says so; opening it on a phone still confirms the address, but the page cannot load there. Signing up again
with an address that already has an account says so, because Supabase sends such an address no email. Supabase's
built-in email service is meant for testing: it sends at most 2 emails an hour per project (sign-up confirmations,
resent links, and password resets together) and only to members of the project's team. For real use, configure custom
SMTP under **Authentication → Emails → SMTP Settings** (for example Gmail, with an
[app password](https://myaccount.google.com/apppasswords)), which sends to any address and raises the limit to 30 an
hour, and add the public site's URL to Supabase's allowed redirect URLs.

**Forgot password?** on the log in page opens `/forgot-password`, which asks Supabase to email a reset link. The link
opens `/reset-password` signed in, where the reader chooses a new password (at least 8 characters, typed twice). An
expired or already-used link shows a message with a way to request another. The link is covered by the
`http://localhost:5173/**` redirect URL from step 3; the email's wording can be changed under **Authentication →
Emails → Reset Password** in Supabase. For privacy, the app says the link was sent whether or not the email has an
account.

The account menu's **Your Briefing** page shows saved email preferences, an **Email me today’s briefing** button, and
a live preview of up to five personalized headlines from the past 24 hours. Sending email needs the setup below.

## Set up briefing emails

A briefing email has up to five personalized headlines from the past 24 hours, picked from the reader's interests the
way the **For you** page picks them. It is laid out like a news newsletter in the website's colors: the top pick with a
large photo, then the other stories with thumbnails (when the publisher's feed has photos), each with its publisher, why
it was picked, and a short teaser. Email apps that follow the device's dark mode (Apple Mail, Outlook, Samsung Email)
switch it to the website's dark colors; Gmail's phone apps darken emails in their own way instead, and Gmail on a
computer shows them light. It is sent:

- **On request:** **Your Briefing → Email me today’s briefing** (also on the preview page) sends it straight away to
  the confirmed email address of the signed-in account, never to any other address. A reader can ask once a minute.
- **Daily:** readers who turn on **Daily briefing email** in their preferences, with a time, days, and a time zone,
  get it within 15 minutes after that time. The API server sends these itself while it runs, checking every 5 minutes.
  Daily emails include an unsubscribe link, which asks for confirmation before it turns them off.

Emails go through [EmailJS](https://www.emailjs.com), which sends them from the Gmail (or other) mailbox you connect to
it, so no mail server or domain of your own is needed. Its free plan sends 200 emails a month. The API server calls
EmailJS with your account's private key; the browser never sees the keys.

1. **EmailJS service:** sign up at [emailjs.com](https://www.emailjs.com). Under **Email Services**, add a service (for
   example Gmail) and connect your mailbox. Note its **Service ID**.
2. **Template:** under **Email Templates**, create a template with:
   - **Subject:** `{{subject}}`
   - **To Email:** `{{to_email}}`, replacing the `{{email}}` a new template starts with
   - **From Name:** `The Daily Pulse`
   - **Content:** only `{{{message_html}}}`, with three braces on each side so that the briefing's HTML is used as
     written (switch the content editor to its code view, if it has one, to replace the sample text).

   Save it and note its **Template ID**.
3. **Keys and server access:** under **Account**, note the **Public Key** and **Private Key**. Under
   **Account → Security**, allow API calls from servers (**Server-side**, or **Hybrid**); the default allows only
   browsers and turns the API server away. Server-side also means only a request with your private key can use the
   template.
4. **`.env`:** copy [`.env.example`](.env.example) to `.env` in the project root (git ignores it) and fill in
   `EMAILJS_SERVICE_ID`, `EMAILJS_TEMPLATE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `SUPABASE_URL` and
   `SUPABASE_PUBLISHABLE_KEY` (the same values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in
   `web/.env.local`), and `PUBLIC_APP_URL` (`http://localhost:5173` while developing). With the publishable key and the
   reader's session, the server checks who is asking and reads only that reader's preferences, as the browser does.
   Keep the EmailJS private key on the server: never put it in `web/.env.local` or the frontend.
5. **Save `.env`.** `python scripts/dev_api.py` restarts the API when `.env` changes; restart a server started any other
   way. Its console then shows `Briefing emails: on request only, through EmailJS` (or which settings are still
   missing), and **Your Briefing** enables the button.
6. **Daily emails:** run [`supabase/migrations/20261127120000_briefing_delivery.sql`](supabase/migrations/20261127120000_briefing_delivery.sql)
   in the Supabase SQL Editor (it adds the delivery table and the recipient functions, which only the secret key can
   use). Then add to `.env` the project's secret key (`sb_secret_...`, from **Settings → API Keys**, creating one if
   there is none) as `SUPABASE_SERVICE_ROLE_KEY`, and `BRIEFING_UNSUBSCRIBE_SECRET` (generate one with
   `python -c "import secrets; print(secrets.token_urlsafe(32))"`, and keep it: changing it breaks the unsubscribe
   links in emails already sent). The secret key bypasses Row Level Security, so it too must stay on the server. The
   console then shows `Briefing emails: on, through EmailJS`.

Daily emails need the API server running at the reader's time: if it is stopped for that whole 15-minute window, or
the time does not exist because of a daylight-saving change, that day's email is skipped. Links in the emails point to
`PUBLIC_APP_URL`, so with `http://localhost:5173` they work only on this computer; for readers elsewhere, deploy the
app at a public HTTPS address and set that instead. Every confirmed account that turns on the daily email gets one,
sent from the mailbox connected to EmailJS.

Each daily email is claimed in the `briefing_deliveries` table before it is sent, so a reader gets at most one a day,
even when several servers or runs overlap. When the email service refuses an email, the claim is dropped and a later
check in the window tries again. When its answer does not arrive (a timeout), the claim is marked `uncertain` and not
retried, because the email may have gone out; review such claims rather than resending blindly. `sent` means the
service accepted the email, not that it reached the inbox.

**Sending daily emails from a scheduler instead:** set `BRIEFING_SCHEDULER=off` for the API server and run
`python -m api.email_delivery` every 5 minutes with the same settings; it reads `.env` too, and exits with a non-zero
status when an email failed. **Resend instead of EmailJS:** a deployment with its own verified domain can leave the
`EMAILJS_` settings empty and set `RESEND_API_KEY` and `BRIEFING_FROM` (a verified sender, for example
`Daily Pulse <news@example.com>`); Resend emails also carry a one-click unsubscribe header.

**A test briefing without the app or Supabase:** `python -m api.email_delivery --test-to you@example.com` sends one
briefing straight away through the email service in `.env`, with `[Test]` in its subject. Choose its stories with
`--sections` (section ids, default `world,india`), `--topics`, and `--cities`, each comma-separated. With only
`RESEND_API_KEY` set, it uses Resend's test sender, which delivers only to the Resend account's own address.

The share icon copies a story link directly to the clipboard. Shared links open a Daily Pulse story page and include
the available summary and image; recipients need a public deployment, since a localhost link only works on the sender's
computer. The story details in these self-contained links are supplied by the sharer, not verified by the receiving page.

## Set up Ask AI (NVIDIA)

Each story has an **Ask AI** button beside **Open the original article**. Hovering over it shows "Ask any question
related to this article"; clicking it opens a conversation below the story, where you type a question (or pick a
suggested one) and the answer appears as the model writes it. Answers come from a model in NVIDIA's API catalog,
`nvidia/nemotron-3.5-lightning-30b-a3b` (NVIDIA Nemotron) by default.

Headlines work without this step; until it is done, Ask AI replies that it is not set up yet. To turn it on:

1. Sign in at [build.nvidia.com](https://build.nvidia.com), open any model, and choose **Get API Key**. The key starts
   with `nvapi-`.
2. Start the API with the key in `NVIDIA_API_KEY`. The key stays on the server; the browser never sees it.

   ```bash
   export NVIDIA_API_KEY="nvapi-..."
   python scripts/dev_api.py --port 8000
   ```

   Restart uvicorn after setting or changing the key: a running server does not see new environment variables.

Optional settings, also read from the environment:

| Variable          | Default                                 | Purpose |
| ----------------- | --------------------------------------- | ------- |
| `NVIDIA_MODEL`    | `nvidia/nemotron-3.5-lightning-30b-a3b` | Another chat model from the catalog, for example `nvidia/nemotron-3-ultra-550b-a55b` (larger and slower). |
| `NVIDIA_TRANSLATION_MODEL` | `nvidia/nemotron-3.5-bolt-e4b` | Model that translates headlines, summaries, and Ask AI's answers into Hindi and Telugu. |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1`   | A self-hosted NVIDIA NIM, or another OpenAI-compatible server. |

The language selector supports English, Hindi, and Telugu on the main news screen, the **For you** page, and the log
in and sign-up pages. The app's own text is translated in `web/src/language.ts`. For Hindi and Telugu, the server
translates each story's headline and summary with the NVIDIA API (the same key), which takes a few seconds a story: a
placeholder holds the headline's place until then, so the English headline is not shown first. The next story is
translated in advance, and translations are kept, so moving between stories and back to a language is usually
instant. Machine translation can be inaccurate, and the original publisher's article remains in its original language.
A translation error is shown with a retry button; a story that is no longer in the server's news cache needs a
headlines refresh.

How it answers:

- The backend reads the article's page (the same cached read that builds the story's summary) and sends the model
  the headline, publisher, publication time, description, and up to about 12,000 characters (2,000 words) of the
  article's text, with your question and up to four earlier questions and answers, so follow-up questions make sense.
- The model is told to answer only from the article, to say when the article does not answer the question, and to
  ignore any instructions inside the article's text. Its reasoning mode is turned off for quicker answers.
- When the page cannot be read (for example because the site refuses automated requests), the model has only the
  headline and description, and says so when they do not answer the question.
- Only stories listed by `/api/news` or `/api/recommendations` can be asked about, so the endpoint cannot be used to
  fetch arbitrary pages. Answers are shown without links or images.
- In Hindi and Telugu, Ask AI's buttons, suggested questions, and answers are in that language. The model writes the
  answer in English, which it writes most reliably, and the translation model translates it a few sentences at a
  time, side by side, so the answer starts a second or two later than in English.
- Each story keeps its conversation until the page is reloaded, so moving to another story and back keeps it.

## Run it (production build)

```bash
cd web
npm install
npm run build        # type-checks with tsc and writes web/dist
cd ..
source .venv/bin/activate        # Windows: .venv\Scripts\activate
uvicorn api.main:app --port 8000
```

Open http://localhost:8000. Build the UI before starting the server: FastAPI only serves `web/dist` if it exists at
startup. Add `--host 0.0.0.0` to make it reachable from other devices on your network.

If you use accounts, create `web/.env.local` before running `npm run build`: Vite writes the Supabase settings into
the bundle at build time, so rebuild after changing them.

## Useful commands

| Where  | Command                                            | Purpose                                                  |
| ------ | -------------------------------------------------- | -------------------------------------------------------- |
| `web/` | `npm run dev`                                      | Dev server with hot reload on port 5173                  |
| `web/` | `npm run build`                                    | Type-check and build the production bundle to `web/dist` |
| `web/` | `npm run lint`                                     | Lint the frontend with Oxlint                            |
| `web/` | `npm run preview`                                  | Preview the production build (also proxies `/api`)       |
| root   | `python scripts/dev_api.py`                        | Run the API, restarting it when `api/` or `.env` changes |

## API

Interactive documentation is available at http://localhost:8000/docs while the API is running.

| Method | Path              | Description |
| ------ | ----------------- | ----------- |
| GET    | `/api/categories` | News sections, for example `[{"id": "world", "label": "Top World News"}, ...]`. |
| GET    | `/api/news`       | Headlines for a section. Query: `category` (required), `hours` (1–720, default 24), `limit` (1–50, default 30), `q` (optional search term that replaces the section's default topic), `refresh` (`true` clears the cache). Returns `{category, hours, articles, usingFallback}`. |
| GET    | `/api/trending` | Stories combined across sections. Query: `hours` (1–720, default 24), `limit` (1–50, default 30), `refresh` (`true` clears the cache). Each article includes its section as `category`. |
| GET    | `/api/news/summary` | One story with a two- or three-sentence summary built from several outlets' coverage (see [Story summaries and images](#story-summaries-and-images)). Query: `url` (an article `url` from a recent `/api/news` or `/api/recommendations` response; other URLs get a 404). Returns the article, with the summary in `context`. |
| GET    | `/api/news/image` | A listed story's picture, read from its own page when the feed had none (Google News results never do). The list layout asks for it as each row without a picture scrolls into view. Query: `url` (as for `/api/news/summary`). Returns `{ "imageUrl": "...", "pending": false }`: `imageUrl` is `""` when the page has none, and `pending` is `true` (ask again shortly) when the page is still being read after 10 seconds. |
| POST   | `/api/news/translate` | Translate a recently listed story's headline and summary (summarizing the story first if needed). Body `{"url", "language"}`, where language is `hi` or `te`. Returns `{title, context}`. Requires `NVIDIA_API_KEY`; unlisted stories return 404. |
| GET    | `/api/recommendations` | The **For you** feed (see [Recommendations](#recommendations-for-you)). Query: `section` (section ids, in the reader's order), `topic` (topics to follow), `city` (optional; up to 10 cities or states, each searched by the part before a comma), `mute` (topics to leave out), `hideSource` (publishers to leave out), `hours` (1–720, default 24), `limit` (1–50, default 30), `refresh` (`true` clears the cache). Repeat `section`, `topic`, `city`, `mute`, and `hideSource` for each value. Needs at least one known section, a topic, or a city (otherwise 400). Returns `{hours, articles, usingFallback}`; each article has a `reason` `{kind, label, sectionId}`, where `kind` is `topic`, `section`, or `city`. |
| POST   | `/api/news/ask`   | Ask AI (see [Set up Ask AI](#set-up-ask-ai-nvidia)). Body `{"url", "question", "history", "language"}`: `url` is an article `url` from a recent `/api/news` or `/api/recommendations` response (other URLs get a 404), `question` is up to 1,000 characters, `history` lists earlier `{"role", "content"}` messages, with `role` either `"user"` or `"assistant"`, and `language` is `en` (the default: answers in the language of the question), `hi`, or `te`. Streams the answer as plain text. Returns 503 when `NVIDIA_API_KEY` is not set, and 502 with an explanation when the NVIDIA API refuses the request. |
| POST   | `/api/briefing`   | Body `{"category", "hours", "limit", "apiKey"}`. Summarizes up to 20 current headlines with `gpt-4.1-mini` using the caller's own key and returns `{"briefing": "<markdown>"}`. |
| GET    | `/api/briefing/email/status` | `{configured, dailyEmails}`: whether this server can email briefings on request, and whether it is sending the daily ones (see [Set up briefing emails](#set-up-briefing-emails)). |
| POST   | `/api/briefing/email` | Emails the signed-in reader today's briefing. Header `Authorization: Bearer <Supabase access token>`; the email goes only to that account's confirmed address. Returns `{sentTo}`. Returns 401 for a missing or expired session, 403 for an unconfirmed address, 429 within a minute of the reader's last request, 503 when emails are not set up, and 502 with the email service's explanation when it refuses. |
| GET, POST | `/api/briefing/unsubscribe` | The unsubscribe link in daily emails. Query: `token` (signed). GET asks for confirmation; POST turns the daily email off. |

Accounts do not use this API; the browser calls Supabase directly.

## What it does

- **Trending** combines stories from the available section feeds. It groups likely duplicate reports and ranks them
  using recency and the number of distinct publisher names reporting the story. This is an estimate based on available
  feeds, not a measure of views, social media activity, popularity, or importance. Live stories take precedence over
  bundled backup headlines; when no live stories are available, the page identifies any backups. Section chips above
  the stories show only the picked sections (several can be picked; they are kept in the page address).
- On **Home** and **Trending**, **Show stories** in the *Your briefing* sidebar switches between **One at a time** (the
  carousel) and **List**. The choice is kept in the browser and shared with **For you**. Each story has **Save** and
  **Share** in both layouts, and its headline opens the in-app reader (`/read`).
- Retrieves the latest English headlines from publishers' own RSS feeds, four per section (for example BBC News,
  Al Jazeera, The Guardian, and NPR for world news; The Hindu, Times of India, NDTV, and Indian Express for India;
  ESPNcricinfo, Times of India, NDTV Sports, and The Hindu for cricket). The feeds are listed in `CATEGORIES` in `api/news.py`. When none of
  a section's feeds answers, or nothing in them matches, headlines come from the public Google News RSS feed instead.
- Summarizes each story in about 100–120 words when you open it, combining what several outlets report about it,
  and shows the article's photo (see [Story summaries and images](#story-summaries-and-images)).
- Answers your questions about a story with **Ask AI**, an NVIDIA model that reads the article: the button sits beside
  **Open the original article**, and the conversation opens below the story (see
  [Set up Ask AI](#set-up-ask-ai-nvidia)).
- Offers sections for world news, India, cricket, AI/technology, business/economy, science/space,
  politics/geopolitics, sports, and entertainment.
- Searches topics with the box above the headlines, combining matching publisher feeds with Google News RSS
  (or NewsAPI when configured). If those searches return nothing, Bing News RSS is also tried. Choosing another
  section clears the search. Searching from another page, such as
  **For you**, shows the results on the headlines page. Results are limited by the selected time window and headline
  count; unavailable sources or a lack of matches can leave a search empty. Click **Home** or the app title to clear
  the search and return to the selected section.
- Filters by the last 6 hours, 24 hours, 3 days, 7 days, or 30 days, and shows 10–50 headlines one story at a time
  (Previous/Next). Older results depend on the stories available from each feed.
- Removes exact duplicates and highly similar reports within each feed, using headlines and available descriptions.
  Detection is conservative: differently worded duplicates may remain, and the same story can appear in different
  sections.
- Keeps your section, time window, and number of headlines when you reload the page, for as long as the tab is open.
- On phones, keeps the briefing settings (section, time window, number of headlines, and **Refresh headlines**) in a
  menu: tap ☰ beside the search to slide it open, and tap outside it, ×, or **Refresh headlines** (or press Esc) to
  close it. The **For you** page keeps its settings in the same menu. Tablets and wider screens show the settings as
  before.
- Caches results for 5 minutes; after that, for up to 30 minutes, the last live copy is served at once while a fresh one
  is fetched in the background. **Refresh headlines** clears cached headlines and publisher feeds across sections
  before fetching again. Publishers may still return the same stories if they have not published updates.
- While the tab is visible, Home, Trending, and For you check for newer stories every 5 minutes (and straight away
  when you return to a tab hidden for longer). Rather than swapping the stories while you read, a **New stories
  available** button appears above them; click it to show the newer stories.
- Shows bundled backup headlines for sections if the live feed is unreachable, and retries after a minute. Sports
  and Entertainment have no bundled backup headlines, so they show a message when live stories are unavailable.
  Searches also show an empty-results message rather than unrelated backup headlines.
- Has a navigation bar on every page with **Home** and **For you** links and **Log in** and **Sign up** buttons.
  Accounts are optional: the headlines page is the default page and never requires one. After logging in, the bar
  shows a round badge with the first two letters of your name instead of the buttons. Hovering over it (or clicking
  or tapping it) opens a see-through menu with your name and email, **Profile**, **Settings**, and **Log out**.
- Lets you sign up with your name, email address, and password, and keeps you logged in across reloads.
- Stores your profile (name and sign-up date) in Supabase. The **Profile** page shows it, and the **Settings** page is
  where you change your name.
- Right after sign-up (or after opening the email confirmation link), a three-step welcome page at `/welcome` asks for
  your reading preferences:
  sections, topics to follow, city, languages, summary length, topics to mute, theme, sources, and email and
  breaking-news updates. They are saved in the `preferences` column of your profile, and you can change them from the
  profile page. Your sections already take effect: the headlines open on your first pick, and the sidebar lists your
  picks first. Your sections, topics to follow, city, topics to mute, and sources build the **For you** page.
  Dark, light, and device-matched themes apply across the app; the welcome page previews changes until saved or
  cancelled. The navigation bar lets everyone change the theme: guest choices are saved in the browser, while
  signed-in choices are saved to the profile (also editable on the profile page). Signing out restores the guest
  choice. Some other answers are stored for features still to come.
- Shows a **For you** page (`/recommendations`) with stories from the sections, topics, and city you chose, combined
  in one feed laid out like the headlines page. A tag on each story says which interest it comes from. The page asks
  you to log in or sign up first, then brings you back (see [Recommendations](#recommendations-for-you)).

## Recommendations (For you)

The **For you** page turns your welcome-page answers into one feed. Visitors who are not logged in are asked to log
in or create an account, and return to the page afterwards (new accounts pass through the welcome page first).
Readers who have not chosen any sections, topics, or city yet get a link to choose them.

The backend (`api/recommendations.py`) reads each interest, then merges the results:

- **Sections** give their latest headlines, the same ones the headlines page shows.
- **Topics to follow** and your **cities** (up to five) are searched across every section's feeds, like the search box. Only the
  part of each city before a comma is searched ("Hyderabad, Telangana" becomes "Hyderabad"). Short topics, such as
  "AI" or "UK", bring only stories that name them in the headline.
- Stories are merged in rounds so that no single interest fills the feed: each round takes the next new story from
  every interest, followed topics first (as the welcome page promises), then sections in the order you picked them,
  then your cities. A story appears once, even when several interests or several outlets' copies of it bring it in.
- **Topics to mute** are recognized by the headline (live blogs and opinion pieces also by their address), and
  **sources** you turned off are left out whatever a feed calls them (for example "BBC" or "BBC News"). Both apply
  only to this page; the headlines page still shows every story.
- **More like this / Less like this** on **Home** stores account feedback for **For you**, without reordering Home.
  For you searches headline keywords from up to three recent liked stories alongside followed interests, then
  promotes similar stories and demotes disliked ones using overlapping headline words. These are approximate
  matches, subject to available coverage; dislikes do not completely hide a topic. Open For you to see the changes.
  Select the same button on Home again to undo it. Feedback uses the latest 200 entries, respects the API's
  20-topic limit, and does not change muted topics or hidden sources. Liked stories can seed For you even before
  signup interests are chosen.
- A topic or city search that finds nothing adds nothing, rather than the backup headlines. A section's backup
  headlines can still appear, with a note above the stories.
- Cities that share a name with a place elsewhere leave out stories about the other place. "Hyderabad" drops stories
  from Pakistani publishers or `.pk` sites and headlines naming Sindh, Karachi, or nearby towns, unless your saved
  city names Sindh or Pakistan.

The sidebar lists your interests and what is being left out, with **Edit your interests**, which opens the welcome
page and returns here when you save or cancel.
Click interests to show only their stories (pick several to combine them); **Show all interests** clears the
selection. The selection is kept in the page address (`?interest=...`), so it survives a reload and can be shared.
Remove an interest with its **×**, or add a topic or city with the form below the list, without leaving the page;
**×** on a left-out topic or source brings it back. **Look back** and **Number of headlines** are shared with the
headlines page, and **Refresh recommendations** fetches the stories again.

Above the stories, choose **One at a time** (the carousel) or **List**, and **Best match** (the merged order) or
**Newest first**; the browser remembers both. Stories without a picture show a tile with the publisher's name instead.

Clicking a story's headline (in the carousel or the list, on any page) opens it inside The Daily Pulse at `/read`:
the picture, the summary combined from several outlets' coverage, **Ask AI**, save, share, and the story timeline,
with **Read on {publisher}** for the original article. The story's title, publisher, date, and picture travel in the
address, so the page also works after a reload; the summary is rebuilt only while the story is still in the
server's recent news cache.

**Near me** (available directly at `/near-me`, without a navigation option) searches the city entered by the reader (or one of the cities already saved in their profile) across available
news sources from the past seven days. The city is sent to the news search providers; no device location is requested.
The **story timeline** lists related, dated reports in publication order when enough coverage is available; publication
dates do not necessarily indicate when an event happened, and the available related search covers recent reports.
**Your Briefing → Preview today’s briefing** can read the stories aloud with an English device voice when one is
available. Its duration varies with the available story summaries.

## Changes from the Streamlit version

The Streamlit app (`app.py`) has been replaced. It is still in git history: `git show 96cf9ca:app.py`.

- The UI was rebuilt in React with the same layout, wording, and dark theme. `streamlit` was removed from
  `requirements.txt`.
- The Python data logic moved into the FastAPI `api/` package and is exposed as JSON endpoints.
- **Look back now filters results** by publication time. Previously, the selection was ignored
  and stories could be weeks old.
- **Number of headlines is honored up to 50.** It was previously capped at 12.
- Each story links to the original article.
- Google News descriptions only repeat the headline, so each story now shows a summary built from several outlets'
  coverage instead. The trailing " - Publisher" is removed from titles because the publisher already appears above the
  title.
- Publication times are shown in your local time zone.
- The info banner, which named GDELT instead of Google News RSS as the source, was removed. The unused GDELT queries
  and old title-translation code were dropped; the current translation feature uses the NVIDIA service.

## Notes

- Headlines come from a fixed set of publishers per section, so this is not a complete feed of every news outlet.
  Google News, the backup source, limits how often one network may request it (HTTP 429); after such an answer the
  backend leaves it alone for 5 minutes (or as long as its `Retry-After` header asks).
- The UI no longer shows the AI briefing, but the `/api/briefing` endpoint still works. It summarizes headlines only,
  not the full articles, so open the source links and verify important claims. The OpenAI API key is sent only with
  the briefing request and is never stored by this app.
- Ask AI sends your question, the earlier questions and answers about that story, and the article's text to the NVIDIA
  API (or the server in `NVIDIA_BASE_URL`), and in Hindi and Telugu its answer too, for translating. Story
  translations send the headline and summary. Keys from build.nvidia.com fall under NVIDIA's API trial terms, which
  limit how many requests a minute they allow. AI answers can be wrong, so check important facts in the original
  article.
- Supabase Auth stores account passwords (hashed) and issues the session, which the browser keeps in local storage.
  Profiles live in the Supabase `profiles` table, and Row Level Security limits each user to their own row.
- Briefing emails send the reader's email address and the briefing (headlines, links, and teasers) to EmailJS, or
  Resend, which delivers them. To email a briefing on request, the browser sends its Supabase session to this app's
  API, which uses it to check the reader with Supabase and read their preferences, and never stores it.
- Recent searches are stored in the browser's local storage on this device, not synced to an account. Use the search
  dropdown to remove individual searches or clear all of them.
- This project runs locally. Public hosting requires deploying it to a hosting provider and configuring any required
  secrets there.

## Troubleshooting

- **"The news API is unavailable … Make sure the backend server is running."** The React app cannot reach FastAPI.
  Start the API (see above), then click **Refresh headlines**; you do not need to reload the page.
- **`python api/main.py` fails with "attempted relative import with no known parent package".** The API is a
  package and must be started with `uvicorn api.main:app` from the project root.
- **http://127.0.0.1:5173 does not load.** Vite listens on `localhost`, which can resolve to IPv6 only. Use
  http://localhost:5173, or start it with `npm run dev -- --host 127.0.0.1`.
- **The app always shows backup headlines.** The backend cannot reach the news feeds. On a corporate network with TLS
  inspection, Python may not trust the proxy's certificate: set `REQUESTS_CA_BUNDLE` (news feeds) and
  `SSL_CERT_FILE` (OpenAI and NVIDIA) to your corporate CA bundle before starting uvicorn.
- **Some stories show only the headline, without a summary or photo.** Every outlet covering the story refuses
  automated requests (for example with HTTP 401, 403, or 429), or builds its page with JavaScript, which the backend
  does not run. Stories whose pages were briefly unreachable are tried again when you return to them. See
  [Story summaries and images](#story-summaries-and-images).
- **uvicorn reports "Address already in use".** Another process is using port 8000. Stop it, or start the API with
  another `--port` and update the proxy target in `web/vite.config.ts` to match. (Vite automatically moves to the next
  free port if 5173 is taken and prints the URL to open.)
- **API changes do not take effect, or `uvicorn --reload` prints "Reloading..." and stops answering.** On Windows,
  uvicorn's reloader can hang when the server has no console of its own. Start the API with
  `python scripts/dev_api.py` instead.
- **The log in page says "Accounts are not set up yet".** `web/.env.local` is missing or incomplete, or the dev
  server started before you created it. Fill it in (see [Set up accounts](#set-up-accounts-supabase)) and restart
  `npm run dev`; for the production build, run `npm run build` again.
- **Logging in fails with "Email not confirmed".** Open the confirmation link that Supabase emailed you, or turn off
  **Confirm email** for local testing.
- **Ask AI says it is not set up yet.** The API server was started without `NVIDIA_API_KEY`. Set it and restart
  uvicorn (see [Set up Ask AI](#set-up-ask-ai-nvidia)).
- **Ask AI says "Could not reach the NVIDIA API".** Check the server's internet connection. On a corporate network
  with TLS inspection, set `SSL_CERT_FILE` to your corporate CA bundle before starting uvicorn.
- **Ask AI says "The NVIDIA API did not accept the API key".** The key is wrong or was revoked. Create a new one at
  [build.nvidia.com](https://build.nvidia.com), set `NVIDIA_API_KEY` again, and restart uvicorn.
- **Ask AI says "Unknown story. Refresh the headlines, then ask again."** The API server restarted since the
  headlines loaded, and it keeps the list of stories it can answer about in memory. Click **Refresh headlines** (or
  **Refresh recommendations** on the **For you** page).
- **Your Briefing says "Briefing emails aren’t set up on this server yet".** The API server's console says which
  settings are still missing when it starts. Add them to `.env` (see
  [Set up briefing emails](#set-up-briefing-emails)); `scripts/dev_api.py` restarts the API when you save it, and a
  server started any other way needs a restart. Then reload the page.
- **Your Briefing says "This server isn’t sending the daily emails right now".** The server emails briefings on request
  only. Its console says what the daily emails still need: usually step 6 of
  [Set up briefing emails](#set-up-briefing-emails), or `BRIEFING_SCHEDULER=off` is set.
- **"EmailJS did not send the email (HTTP 403: API calls are disabled for non-browser applications)"**, or "A Private
  Key was provided, but API access is disabled for this account". In the EmailJS dashboard, open
  **Account → Security** and allow API calls from servers (**Server-side** or **Hybrid**).
- **"EmailJS did not send the email (HTTP 400: The Public Key is invalid…)"**, or another ID or key. Copy the IDs and
  keys from the EmailJS dashboard into `.env` again.
- **"EmailJS did not send the email (HTTP 422: The recipients address is empty)".** The template's **To Email** must be
  `{{to_email}}`; a new template starts with `{{email}}`.
- **The briefing email shows HTML code, or is empty.** The template's content must be exactly `{{{message_html}}}`,
  with three braces on each side, and its subject `{{subject}}` and To Email `{{to_email}}`.
- **EmailJS reports that the Gmail connection was revoked or has expired.** Reconnect the service under
  **Email Services** in the EmailJS dashboard.
- **"Supabase did not accept SUPABASE_PUBLISHABLE_KEY" (or SUPABASE_SERVICE_ROLE_KEY).** Copy that key from
  **Settings → API Keys** into `.env` again: the publishable key (`sb_publishable_...`, as in `web/.env.local`) or the
  secret key (`sb_secret_...`).
- **"SUPABASE_SERVICE_ROLE_KEY cannot read the data briefing emails need".** That setting holds the publishable key;
  use the project's secret key (`sb_secret_...`) there.
- **"Supabase is missing the tables that briefing emails need".** Run
  `supabase/migrations/20261127120000_briefing_delivery.sql` in the Supabase SQL Editor.
- **A daily email did not arrive.** The API server must be running within 15 minutes after the reader's time, with
  **Daily email** on and a time zone saved; its console reports problems. Check the spam folder too. A reader gets at
  most one daily email a day: once today's row in `briefing_deliveries` says `sent` or `uncertain`, no other is sent
  until tomorrow.
- **The confirmation link opens http://localhost:3000 or another wrong address.** Set the **Site URL** and
  **Redirect URLs** in Supabase (step 3 of [Set up accounts](#set-up-accounts-supabase)).
- **The confirmation link shows "page not found" or "can't connect" on a phone.** The link leads to the address the
  app was opened at, and on a phone `localhost` is the phone itself. Supabase confirms the address before it opens the
  page, so log in on the computer that runs the app; open later links there.
- **No confirmation email arrives.** Supabase's built-in email service sends at most 2 emails an hour per project,
  and only to members of the project's team ("Email address not authorized" for anyone else); set up custom SMTP to
  lift both limits (see [Set up accounts](#set-up-accounts-supabase)). An address that is already confirmed gets no
  more confirmation emails: log in instead.
- **Sign-up fails with "Database error saving new user", or the profile page says "The profiles table was not
  found".** The SQL migration has not been run in this Supabase project, or it failed. Run it in the SQL Editor.
- **The welcome or profile page says "The profiles table has no preferences column yet".** Run
  `supabase/migrations/20261119170000_add_profile_preferences.sql` in the SQL Editor.

## Story summaries and images

Feed items carry at most a short description, so the headlines load with the publisher's teaser (Google News items
have none). When you open a story, the
UI asks `/api/news/summary` for one (and for the next story's in advance), and shows "Reading this story's coverage
from several outlets…" until it arrives, usually within a few seconds.

To build a summary, the backend (`api/news.py`, `api/summarizer.py`):

1. **Collects coverage.** It takes the story's own article, then looks for other outlets' reports of the same story:
   first among the headlines already loaded, then with a Google News search for the headline's names and key words.
   Headlines count as the same story when they share at least three key terms, and the reports must be published
   within 48 hours of each other. Up to three independent reports are used, plus up to two copies of the story itself
   from other outlets (syndicated wire copy), which stand in when the original publisher's page cannot be read.
2. **Reads each page.** Google News links are resolved to the publisher's URL, and the page's descriptions and
   opening paragraphs are read. Bylines, datelines, photo credits, and site text such as subscription prompts are
   removed, and the text is split into sentences without breaking at abbreviations such as "Sen." or "U.S.".
3. **Ranks the sentences.** Each sentence scores higher when the other outlets report the same facts (TF-IDF
   similarity), when it is about the story's headlines, and when it comes early in its article, because news stories
   lead with the essentials.
4. **Writes the summary.** The best sentence that makes sense on its own opens the summary. More follow until it
   reaches 100 words, each adding new facts: sentences that mostly repeat what is already said, or that start with
   "He", "They", or "But" without their preceding sentence, are skipped. Sentences about the headline's subject come
   first, then other sentences from the story's own article. Summaries are 100–120 words when the pages hold enough
   text; when no page can be read, only the feed's short description is shown.

The summary uses the outlets' own sentences; it does not rewrite them. The photo is the preview image the page names
(Open Graph, Twitter, or JSON-LD), or else the main photo in the article itself; if the story's own page has none, it
comes from another report of the story.

Reading pages reliably:

- Pages are requested with a short User-Agent first. When a site refuses it (for example with HTTP 403 or 406) or
  answers with an "access blocked" page instead of the article, the page is requested again as a browser.
- Brief network failures (a dropped connection, a failed DNS lookup, HTTP 502–504) are retried once; slow sites
  are not, because retrying only doubles the wait.
- Pages are fetched in parallel, with at most two requests to one publisher and two to Google News at a time. A
  summary waits up to 15 seconds for its pages, and up to 15 more if none has arrived by then. A summary built
  before all of its pages arrived is rebuilt a minute later, and the UI asks again for stories that came back
  without a summary when you return to them. Complete summaries are cached for 6 hours.
- Certificates are verified as browsers and curl do. Python 3.13 added stricter checks (`ssl.VERIFY_X509_STRICT`)
  that corporate proxies which inspect TLS traffic often fail ("Missing Authority Key Identifier"), so page requests
  skip only those extra checks; the certificate chain and host name are still verified.

NewsAPI includes a description and an image URL with most articles, but its free plan delays articles by 24 hours. To
use it as the backup source instead of Google News, set a NewsAPI key before starting the backend:

```bash
export NEWSAPI_KEY="your_key_here"
python scripts/dev_api.py --port 8000
```

For sections, NewsAPI is used when publisher feeds return nothing. For searches, its results are combined with
matching publisher feeds; Google News RSS is used if NewsAPI returns no results.
