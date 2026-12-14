# EasyTableBook

Booking software for small Australian cafés, restaurants and pubs. It replaces the paper diary at the host stand and keeps working when the internet drops.

It's in daily use at a family-owned restaurant, where it replaced a paper diary and a spreadsheet of walk-in numbers.

**[Visit the website](https://easytablebook.com)**

![EasyTableBook on a tablet and phone, beside a restaurant's booking page](media/00-cover.png)

> The source code is private. This repository is a showcase, and the venue and guests in the screenshots are made up.

## What it does

### Run the floor

A live plan of the room shows which tables are free, booked soon, seated or over time.

![Floor plan during a Saturday dinner service](media/02-floor-plan.png)

### See the whole day

Bookings are grouped by start time, with guest counts for each time, meal and day. Staff can change a booking's status or table straight from the list.

![The day's bookings, grouped by time](media/01-overview.png)

### Let guests book online

Each restaurant gets its own booking site. Guests pick a time, give their details and get an instant confirmation, with email reminders and a link to change or cancel.

| Party | Time | Details | Confirmation |
|---|---|---|---|
| ![Choosing the party size](media/12-guest-phone-1-welcome.png) | ![Choosing a time](media/12-guest-phone-2-time.png) | ![Entering guest details](media/12-guest-phone-3-details.png) | ![Booking confirmed](media/12-guest-phone-4-confirmed.png) |

### Learn from each week

Covers are split into bookings, walk-ins, no-shows and parties turned away.

![Weekly metrics](media/07-metrics.png)

<details>
<summary><strong>More screenshots</strong></summary>

**Booking details**
![An expanded booking with contact and dietary details](media/03-booking-details.png)

**Table panel**
![A table's current and upcoming bookings](media/04-floor-table.png)

**New booking**
![The staff booking form](media/05-new-booking.png)

**Walk-ins**
![Logging a walk-in against the half-hour guest limit](media/06-walk-in.png)

**Table layout editor**
![Arranging tables on the floor plan](media/08-table-layout.png)

**Staff app on a phone**

| Overview | Floor plan |
|---|---|
| ![Bookings on a phone](media/10-phone-overview.png) | ![Floor plan on a phone](media/11-phone-floor.png) |

</details>

## How it's built

| Area | Technology |
|---|---|
| Front end | React 19, TypeScript, React Router, Vite |
| Local database | SQLite in the browser, through PowerSync |
| Back end | Supabase: Postgres, Auth and Edge Functions |
| Testing | Jest, React Testing Library, pgTAP |
| Hosting | Bunny.net, deployed with GitHub Actions |

```mermaid
flowchart LR
    UI[Staff app] <--> DB[(SQLite in the browser)]
    DB -- uploads changes --> PG[(Postgres)]
    PG --> PS[PowerSync]
    PS -- streams updates --> DB
    Guest[Guest booking site] --> EF[Edge Functions]
    EF --> PG
```

## Engineering highlights

- **Offline first.** Staff read and write to a database on their own device, so the booking screens never wait for the network. Changes sync in the background.
- **Restaurants kept apart.** Postgres row-level security limits each account to its own restaurant. Automated database tests check this before every deploy.
- **Shared devices.** Several staff can use one tablet, and each change still uploads as the person who made it. The booking history shows who changed what, and deleted bookings can be restored.
- **Times that stay put.** Bookings are stored on the restaurant's clock, so 5 pm stays 5 pm across daylight saving.
- **Updates that don't interrupt service.** New versions download in the background and normally wait until staff choose to update.

## Code samples

Two small pieces of the app, with their tests. They're lightly edited to stand alone.

- **[Upload queue](sample-code/offline-sync/uploadBatch.ts)** ([tests](sample-code/offline-sync/uploadBatch.test.ts)): merges repeated changes to the same booking into one upload, and decides whether a failed upload is sent again, kept or dropped.
- **[Floor plan geometry](sample-code/floor-plan/layout.ts)** ([tests](sample-code/floor-plan/layout.test.ts)): places tables, zooms the plan, works out which tables sit side by side, and warns before double-booking one.

## About

Designed and built by [Jack Schultz](https://github.com/jack-schultz).

Copyright © 2026 Jack Schultz. All rights reserved.
