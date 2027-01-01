# Prof. Dr. G. C. Das: website and appointments

## What is here
- `index.html`: the public page with the booking form. `my.html`: each patient's private page (`/a/...`). `admin.html`: the admin dashboard (`/admin`).
- `core.js`: bookings, daily limit, messages and dashboard data. `worker.js` runs it on Cloudflare, `server.js` on a computer or Node host.
- `docs/`: the public page on GitHub Pages, made by `node build-free-page.js`. Do not edit it by hand.
- Every page has a Bangla and English switch. The Bangla text is in the `B` list in each page.
- `test.js`: the checks (`node test.js`, sends nothing real).

## See it on this computer
Double-click `start-website.bat`, then open http://localhost:4310. The chamber's page is http://localhost:4310/admin and its preview password is in `local.env`. Nothing is sent and nobody else can open it.

## Run it on a server
Needs Node 22.13 or newer. Nothing to install.

    cp .env.example .env      # then fill it in
    node --env-file=.env server.js

Use a host with an always-on process and a permanent disk, or bookings and reminders will be lost. Put HTTPS in front. Run one copy only, and back up the database file daily: it holds patient names, ages and phone numbers.

## Put it online for free: GitHub Pages and Cloudflare
GitHub Pages shows the public page. Cloudflare's free plan runs the booking server, the database and `/admin`.

1. In Cloudflare, open Workers, choose to import a repository, and pick this one. `wrangler.jsonc` holds the setup. Deploy command: `npx wrangler deploy`.
2. Add a secret named `ADMIN_PASSWORD` (10 characters or more) under Settings, Variables and Secrets. Until then nobody can sign in to `/admin`.
3. Put the server's address in `BOOKING` in `build-free-page.js`, run `node build-free-page.js`, and push.

While `BOOKING` is empty, or when the server cannot be reached, the form writes an SMS to the chamber instead and nothing is stored. Free limits are 100,000 requests a day, far above what a chamber needs. Download the Excel list now and then as your own copy.

## Put it online with Render
`render.yaml` holds the setup: one small server in Singapore and a 1 GB permanent disk, about $7.25 a month plus any tax (checked 1 January 2027).

1. Sign in at https://render.com with GitHub and add a payment card.
2. Choose New, then Blueprint, and pick this repository.
3. Type an `ADMIN_PASSWORD` of 10 characters or more when asked. Use a new one, and keep it private.
4. Press Deploy. The address ends in `onrender.com` and has HTTPS.

- Every change to the `main` branch goes online by itself. The site is away for a few seconds each time.
- For your own domain, add it under Settings, then Custom Domains. Then add `SITE_URL` (for example `https://example.com`) under Environment, so links in messages use it.
- The SMS and voice keys from `.env.example` also go under Environment.
- The site copies its database to `/var/data/backups` each day and keeps 7 copies. Render also keeps 7 daily copies of the whole disk. To recover, use a file from `backups`, because a whole-disk copy can catch the database mid-write. All copies are at Render, so download the Excel list now and then too.
- While `index.html` is still marked draft, the site asks search engines not to list it. Anyone with the address can still open it and book.

## Booking, daily limit and confirmation
Patients give name, age, mobile number, type (New, Old, Report) and a day. Under Limit and settings, the admin sets how many patients can book each day. A full day cannot be booked online, but staff can still add a patient. Bookings wait until staff press Confirm, unless automatic confirmation is ticked.

`Download Excel` gives the list as filtered on screen. The file holds patient details, so keep it private.

## Messages
- **From your own phone (now):** open `/admin` on the phone. After Confirm, the SMS app opens with the message written, and you press send. The list records "opened", because the site cannot see whether it was sent. WhatsApp works the same way.
- **Automatic (later):** enter an Alpha SMS key (https://alpha.net.bd/SMS/api/) under Limit and settings. Then confirmations, changes, cancellations and a reminder at 6 PM the day before go out by themselves. The key is stored in the database and never shown again.
- Voice reminder calls need a Twilio account (`TWILIO_SID`, `TWILIO_TOKEN`, `TWILIO_FROM`).
- "Sent" means the service accepted the message, not that the patient read it. A failed SMS or call is retried twice, then shown on the dashboard.
- Limits against misuse: 3 upcoming bookings per phone number, 8 tries an hour per connection, and `DAILY_MESSAGE_LIMIT` messages a day. Phone numbers are not verified with a code.

## Gallery
The photos in `starter-photos` are added once, the first time the site runs. After that, change the gallery on `/admin`.
Add or remove photos and YouTube videos on `/admin`. Photos are resized and lose hidden data such as location. They are stored in the database. Videos play from YouTube.

## Before going live
1. Correct the items marked `class="check"` in `index.html`, add Prof. Das's photo on `/admin` (Photo and video gallery, then Use as main photo), and change `<body class="draft">` to `<body>`.
2. Set the hours in `/admin`.
3. Have a Bangla speaker at the chamber read the messages in `core.js` (`words`).
4. Make one real test booking and check the SMS and the call on a real phone.
