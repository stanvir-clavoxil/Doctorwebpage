# Prof. Dr. G. C. Das: website and appointments

## What is here
- `index.html`: the public page with booking. Opened as a file, it runs as a preview with example times.
- `my.html`: each patient's private page (`/a/...`) to view, move or cancel.
- `admin.html`: the admin dashboard (`/admin`): appointment list, confirmation, Excel, messages, hours, closed days and gallery.
- Every page has a Bangla and English switch. The Bangla text is in the `B` list in each page.
- `server.js`: the server. `test.js`: the checks (`node test.js`, sends nothing real).

## See it on this computer
Double-click `start-website.bat`, then open http://localhost:4310. The chamber's page is http://localhost:4310/admin and its preview password is in `local.env`. Nothing is sent and nobody else can open it.

## Run it on a server
Needs Node 22.13 or newer. Nothing to install.

    cp .env.example .env      # then fill it in
    node --env-file=.env server.js

Use a host with an always-on process and a permanent disk, or bookings and reminders will be lost. Put HTTPS in front. Run one copy only, and back up the database file daily: it holds patient names, ages and phone numbers.

## Free page on GitHub Pages
`docs/` is a public page without `/admin`. Patients fill in a short form, and their own message app opens with the request written to the chamber. They press Send, and the chamber replies to confirm. Nothing is stored on the site, and requests do not appear in the admin dashboard. To add a WhatsApp button, set `WHATSAPP` in `build-free-page.js`. It is made from `index.html`, so do not edit it by hand. After a change to `index.html`, run `node build-free-page.js`.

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

## Booking and confirmation
Patients choose a time and give name, age, mobile number and type (New, Old, Report). The time is held at once, and the booking waits until staff press Confirm. Reminders are planned only after that. To skip this step, tick "Confirm online bookings automatically" under Hours and rules. Bookings made by staff are confirmed at once.

`Download Excel` gives the list as filtered on screen. The file holds patient details, so keep it private.

## WhatsApp and SMS from the dashboard
- WhatsApp opens with the message filled in. Staff press send there, one patient at a time. The list records "opened", because the site cannot see whether it was sent.
- SMS goes out from the site once Alpha SMS is set up. Until then the button opens the SMS app, which works on a phone.

## Messages
| When | Online page | SMS | Voice call |
|---|---|---|---|
| Request received, confirmed, moved or cancelled | yes | at once | no |
| Reminder | 6 PM the day before | 6 PM the day before | 3 hours before (7 PM the day before if that would be earlier than 9 AM) |

- A channel without an account is recorded as "not switched on", never as sent.
- SMS uses Alpha SMS (https://alpha.net.bd/SMS/api/). Voice uses Twilio with a Bangla voice.
- "Sent" means the service accepted the message, not that the patient read or answered it.
- An SMS or call that fails is retried twice, then shown to staff on `/admin`.
- Limits against misuse: 3 upcoming bookings per phone number, 8 tries an hour per connection, and `DAILY_MESSAGE_LIMIT` messages a day.
- Phone numbers are not verified with a code.

## Gallery
The photos in `starter-photos` are added once, the first time the site runs. After that, change the gallery on `/admin`.
Add or remove photos and YouTube videos on `/admin`. Photos are resized and lose hidden data such as location. They are stored in the `media` folder beside the database, so back that up too. Videos play from YouTube.

## Before going live
1. Correct the items marked `class="check"` in `index.html`, add Prof. Das's photo on `/admin` (Photo and video gallery, then Use as main photo), and change `<body class="draft">` to `<body>`.
2. Set the hours in `/admin`.
3. Have a Bangla speaker at the chamber read the messages in `server.js` (`words`).
4. Make one real test booking and check the SMS and the call on a real phone.
