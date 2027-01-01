# FreshPass Mobile: Manual Test Checklist (before each release)

Scope: features added or changed from Sep to Dec 2026.
Run on a **DEV build first**. Then repeat the critical items (1, 4, 5, 14) on the **LIVE build** before release.

Roles: **C** = Customer, **B** = Business owner, **S** = Staff.
Test accounts: use the dev test accounts (ask the team lead).

Pass = expected result matches. Fail = write the test number, device, OS, and a screenshot.

---

## 0. Setup

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 0.1 | All | Open the app on a fresh install | App opens, no crash, correct env shown in release build check | |
| 0.2 | All | Log in with C, B, and S accounts | Each role lands on its own home screen | |
| 0.3 | All | Change language, log out, log back in | Language stays the same | |

## 1. Booking (C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 1.1 | C | Open a business, tap Book Now, pick service, staff, date, time, confirm | Booking is created and shows in My Appointments | |
| 1.2 | C | Open the time list for today | Past times are not shown; times follow the salon's time zone | |
| 1.3 | C | Reschedule an upcoming booking | New time saved; old time is free | |
| 1.4 | C | Open a "Book Again" link from email | Booking flow opens after the app is ready | |
| 1.5 | C | Open a last-minute deal (empty slot), pay, finish | Deal booked; shows in appointments | |

## 2. Booking management (B and S)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 2.1 | B | Calendar: tap an empty slot, choose New Appointment, go through 5 steps | Appointment saved in calendar | |
| 2.2 | B | Open an appointment, tap Reschedule, pick new time | Saved; no late fee charged | |
| 2.3 | B | Home: tap Check In, pick a booking | Check-in saved; status updates | |
| 2.4 | B | Open a finished visit | Shows View & Pay, Update Status, Book Again | |
| 2.5 | S | Open Calendar tab, check availability and leave | Shows own schedule only | |

## 3. Cancellations and policy (B and C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 3.1 | B | Settings > Cancellation policy, pick "Not required", save | Fee fields are locked and greyed out | |
| 3.2 | B | Set a cancellation fee, save | Fee saved and shown to customers | |
| 3.3 | C | Open a booking, cancel | Cancel confirmed; status shows Cancelled on both sides | |
| 3.4 | C | Cancel after the policy window (when fees apply) | Policy text is shown before confirming | |

## 4. Payments and checkout (B and C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 4.1 | B | Finish a visit, open checkout | All options show: card, cash, Not Yet Paid | |
| 4.2 | B | Tap tip chips | Tip set from $5 to $200 | |
| 4.3 | B | Pay by card with a test card | Payment succeeds; receipt shown; amount correct | |
| 4.4 | B | Open Stripe payment sheet | No bank (ACH) option shown; no Link option | |
| 4.5 | B | Connect Stripe, cancel or fail midway | Spinner stops; Retry button shows | |
| 4.6 | B | Home: Total revenue card, Transactions | Stripe status shows and matches payments | |
| 4.7 | B | Start a trial | Trial starts without Stripe | |
| 4.8 | B | Account > Manage plan > change card, remove promo | Card updated; promo removed | |
| 4.9 | C | Buy a product or a plan | Payment works; order or plan appears | |
| 4.10 | B | Apply a promotion at checkout | Discount applied to total | |

## 5. Reels (C, B, S)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 5.1 | B | Create a reel in Reel Studio: trim with seek bar, add text, export | Reel exports and posts; plays on feed | |
| 5.2 | B | Add a phone song: tap pick, check preview, tick copyright box, post | Preview plays until paused; reel posts with music | |
| 5.3 | B | Try to post a phone song without ticking the copyright box | Post is blocked with a message | |
| 5.4 | B | Build an auto reel from clips | Reel builds; short-but-valid clip not refused | |
| 5.5 | C | Upload a reel up to 60 seconds | Accepted up to 60 s total | |
| 5.6 | C | Scroll home reels and feed | Reel plays in place, audio on, no black frames | |
| 5.7 | B | Delete a reel from my feed, AI results, or stats | Reel removed everywhere | |
| 5.8 | C | Tap a reel notification | Reel opens; if deleted, a "Reel not found" message shows | |
| 5.9 | B | Account suspended (test only) | User signed out with a message | |

## 6. AI tools and try-on (C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 6.1 | C | Hair try-on: pick category, then Men or Women | Correct styles listed for the choice | |
| 6.2 | C | Beard and Makeup try-on | Results come back; errors show per look, not for all | |
| 6.3 | C | Open My Freshy Try-On | Titles from category and gender; days grouped | |
| 6.4 | B | Make an AI reel, check quota strip | Counter goes down by 1; at 0 step 2 is blocked | |

## 7. Products and marketplace (B and C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 7.1 | B | Add a product through the 4 steps | Product saved and listed | |
| 7.2 | B | Add product options; set price on one option | Only one price per option; others stay empty | |
| 7.3 | B | Add main photo and option photos | Photo limit follows the rule (4 total or 1 per option) | |
| 7.4 | C | Buy a product, check order tracking | Order shows; status updates | |
| 7.5 | C | Return a product | Return step completes; owner sees it | |
| 7.6 | B | Owner confirms receipt | Status changes to received | |

## 8. Jobs and hiring (B and C)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 8.1 | B | Hiring editor: create a job post | Post saved and shown in Jobs | |
| 8.2 | C | Find Jobs: open a job, tap Apply, submit | Application sent; shows in My Applications | |
| 8.3 | C | Save a job | Shows in Saved Jobs | |
| 8.4 | B | Create a job with no plan | Plan popup shows | |

## 9. Shop and Earn (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 9.1 | C | Open Shop and Earn home | Not "Coming soon" on live; matches dev | |
| 9.2 | C | Open a retailer product link | Opens in Safari View (iOS) or Custom Tab (Android) | |
| 9.3 | B | Pro: open a retailer product, pick "Recommended by" | Choice saved | |

## 10. Ambassador, affiliate, rewards (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 10.1 | C | Open invite link, sign up with the code | Sign-up works; reward credited | |
| 10.2 | C | Open try-on or appointments | $30 reward balance shows | |
| 10.3 | B | Open affiliate dashboard | Dashboard loads with commission data | |
| 10.4 | C | Enrol in a master class | Enrolment confirmed | |

## 11. Staff (S and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 11.1 | S | Log in as staff | Owner-style tabs and quick menu show | |
| 11.2 | S | Open Home | Shows own earnings only | |
| 11.3 | B | Remove a staff member | Staff sees the right message on next open | |
| 11.4 | S | Open Inventory | Not shown (owner only) | |
| 11.5 | B | Business Information: change category | Saved and shown on profile | |
| 11.6 | B | Old account with services, staff, bookings, reels: change category, then check each | All old data still there; nothing deleted or reset | |

## 12. Profile and account (C, B, S)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 12.1 | C | Profile tiles: hold a tile, drag to a new spot, restart app | New order stays | |
| 12.2 | B | Business profile: tap Followers; tap Page Link | Followers list opens; link shares | |
| 12.3 | C | Remove profile photo | Photo removed; default shown | |
| 12.4 | B | Portfolio: drag to reorder; star main photo | Order and main photo saved | |
| 12.5 | B | Account deletion with an active plan | Warning shows before deletion | |
| 12.6 | All | Account > Feedback and Support, send a message | Sent; shows in history | |

## 13. Notifications and links (all roles)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 13.1 | B | Tap a membership notification, press Back | Customer opens; Back returns to the list | |
| 13.2 | C | Tap a template notification | Template opens | |
| 13.3 | C | Open an email link (/open, /book) | Opens after app is ready (no crash on cold start) | |

## 14. Launch and update checks (before upload)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 14.1 | Dev | Install dev build | No force-update screen | |
| 14.2 | Dev | Turn on force update test flag, open app | Force-update screen shows; turn flag off after | |
| 14.3 | All | Install build, publish OTA, reopen twice | Update banner shows; Restart applies it | |
| 14.4 | Dev | Account screen bottom | Version and update date shown | |
| 14.5 | Team | Run npm run android:verify or npm run ios:verify | All lines OK; no ❌ | |

---

## 15. Weekly Challenge (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 15.1 | C | Open the Challenges tab | Challenge feed loads in batches; reels show | |
| 15.2 | C | Open an eligible reel, tap Enter challenge | Entry saved; confirmation shows | |
| 15.3 | B | Open Pro challenge, check eligibility | Shows eligible reels only | |
| 15.4 | B | Apply for rank or challenge (automatic activation) | Status shown; approval handled | |
| 15.5 | C | Tap a challenge notification | Correct challenge opens | |

## 16. Freshy (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 16.1 | C | Open Freshy card on home, then Freshy reels | Freshy card first in home row; reels play | |
| 16.2 | C | Open Freshy profile | Freshy-only overlay and 4-tab profile show | |
| 16.3 | B | Account > Freshy for Pros; open a tutorial | Tutorial videos load (real data) | |
| 16.4 | C | Open Freshy tutorials (customer) | Customer tutorial videos load | |

## 17. Other features (all roles)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 17.1 | C | Home: tap Gives Back banner, submit a nomination | Nomination saved; shows in My Nominations | |
| 17.2 | B | Front desk: Walk-in + Check in | Walk-in saved; check-in works | |
| 17.3 | All | Notification settings: toggle weekly reel reminder | Toggle saved; reminder opens the create reel sheet | |
| 17.4 | C | Upload a local song for a reel (phone music) | Song picked, previewed, and used in the reel | |
| 17.5 | All | Switch language to Arabic | Layout flips (RTL); back arrows point the right way | |
| 17.6 | C | Allow location once | Location asked once per session; sign-up is never blocked | |
| 17.7 | All | Open Feedback from Account | Sent; shows in history | |

## 18. Subscriptions and visit count (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 18.1 | C | Buy a subscription with a visit count (e.g. 5 visits) | Subscription active; visits shown as 5 remaining | |
| 18.2 | C | Book and complete one visit using the subscription | Visits go down by 1 (5 to 4); visit shows as used | |
| 18.3 | B | Open the customer in Business Customer Detail | Same visit count as the customer sees | |
| 18.4 | C | Use all visits | At 0 the subscription shows as used up; no more free visits | |
| 18.5 | C | Cancel the visit (within policy) | Visit count goes back up by 1 | |
| 18.6 | C | Change or cancel the subscription | Status updates; no extra charge shown | |

## 19. Freshy chat and voice receptionist (C and B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 19.1 | C | Open Freshy chat, send a text message | Reply comes back; message history stays | |
| 19.2 | C | Ask Freshy to book or find a service (if offered) | Correct result, no crash | |
| 19.3 | C | Close and reopen the app | Chat history still there | |
| 19.4 | B | Open Voice Receptionist; allow microphone | Permission asked once; screen shows the call state | |
| 19.5 | B | Start and end a voice receptionist call | Call starts and ends cleanly; screen stays awake only during the call | |
| 19.6 | B | Keyboard open in chat | Input box stays above the keyboard | |

## 20. AI reel templates and photo reels (B)

| # | Role | Steps | Expected result | Pass |
|---|---|---|---|---|
| 20.1 | B | Open Reel Templates; pick a template | Template gallery shows (Video and Photo tabs) | |
| 20.2 | B | Pick a photo-design template | Photo step asks for the right number of photos | |
| 20.3 | B | Go through template steps: photos, text, review | Each step saves; back keeps entries | |
| 20.4 | B | Build the reel from a template | Reel builds and appears in My Reels | |
| 20.5 | B | Templated reel with a music choice | Music plays in the reel and in preview | |
| 20.6 | B | Auto reel (one-video flow): build, regenerate, edit | Credit used once; regenerate and edit work | |

## Known gaps (not fully tested yet)
- Items 4.5, 5.9, 6.2, 8.2, 10.1: built, but not fully tested end to end.
- Shop and Earn live behaviour (9.x): checked only on dev.
- Apple and Google purchase flows (4.9): test on a real device, not the simulator.

## Sign-off
- Tester: ____________ Date: ________
- Build (version / build number): ____________
- Env (DEV / LIVE): ______
- Failed test numbers: ____________
