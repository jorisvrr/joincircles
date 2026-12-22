# Design system

The website is the public entrance to Circles, not a web version of the app. It borrows the app's identity (the Orbit, the black canvas, the restrained blue, the serif statements) and presents it as an independent brand site with an editorial application form. All tokens live at the top of [app/globals.css](../app/globals.css); the brand values (name, tagline, domain, Instagram) live in [lib/site.ts](../lib/site.ts).

## Identity

- **Orbit.** In a 100-unit square: ring radius 33, stroke 10, a 34° gap centred at −45°, closed by a blue point (r 6.2) at (73.335, 26.665). The dash array is `187.763 208`, rotated −28°. Drawn by `Orbit` in [components/brand.tsx](../components/brand.tsx); never redraw it by hand. With `draw`, the ring draws itself and the point travels into the gap (1.1 s); static under Reduce Motion.
- **Wordmark.** “circles”, lower case, system sans semibold, tracking −0.03em.
- **Colour.** Canvas `#09090B`; ink white; secondary 62 % white; tertiary 47 % white (raised from the app's 38 % to pass WCAG AA on the web); hairlines 8–12 % white. Blue `#7AA2FF` for the Orbit point, selection dots and focus; deep blue `#2B5CD1` only as light. Errors `#FF9E8C`.
- **Type.** System sans (SF Pro on Apple devices) for interface; `ui-serif`/New York for statements. Serif appears only on the landing, the full-screen moments and the receipt — never on form questions.
- **Icons.** [app/icon.svg](../app/icon.svg), `favicon.ico`, `apple-icon.png` and the share image `opengraph-image.png` all use the same Orbit geometry.

## Composition

**Landing (selected direction).** A centred Orbit, the serif line “Life, well connected.”, one sentence, a compact white “Apply for membership” button and a quiet header and footer, under a faint midnight-blue light from above. Generous negative space; the group sits slightly above the geometric centre. On phones the headline always stacks as “Life, well / connected.” Two alternatives were rendered and rejected: an engraved card rosette (too ornamental) and a left-aligned editorial layout (read as a conventional magazine site).

**Application questions.** A narrow editorial column (520 px; 600 px for review). Small uppercase section label, a 24–30 px medium-weight question, an optional hint. Underlined text fields, open text areas, hairline-divided choice rows with small ring/square indicators, outlined chips with a blue dot when selected. The small “Continue →” pill sits directly below the content, never pinned to the bottom. Back · “n of 14” · Close sits at the top, with a 2 px progress line above it. Enter continues on desktop (⌘/Ctrl Enter in text areas). City and country keep the underlined field; suggestions float below it in a dark panel with 48 px rows, sized to the space above the phone keyboard, and nothing underneath moves. A bordered, boxed alternative was rendered and rejected as too close to app form containers.

**Full-screen moments (preserved).** The introduction, “Good to meet you, {name}.”, the referral acknowledgement and the receipt with its Submitted · Review · Decision timeline keep the app's character: blue light, serif reveal, Orbit, a full-width action. The contrast between these moments and the quiet form is intentional.

**Review room.** A denser, functional layout with its own stylesheet ([review.css](../app/%5Broom%5D/review.css)): status tabs with counts, filters, a tabular list, a detail view with a sticky private-review panel, history, a two-step deletion and an activity log. Signing in is one card that changes in place: password, then a one-time code (the first time, with a QR code to set it up).

## Tokens

| Group | Values |
| --- | --- |
| Spacing | 4 · 8 · 12 · 16 · 20 · 24 · 32 · 44 px (`--s1`…`--s8`); page gutter `clamp(24px, 3.2vw, 56px)` |
| Radii | Fields 18, cards 20, buttons fully rounded |
| Targets | At least 44 px for every control |
| Inputs | At least 16 px text so iOS never zooms |
| Motion (site) | press 160 ms · quick 240 ms · standard 380 ms · emphasized 500 ms · reveal 900 ms · orbit 1.1 s; easing `cubic-bezier(.32,.72,0,1)` (critically damped) |

## Motion

- Questions enter with opacity and a few pixels of rise, staggered in reading order. No horizontal slides, no springs.
- Serif statements reveal word by word; screen readers get the full sentence once.
- **Landing → application.** A React `<ViewTransition>` carries the Orbit from the landing emblem into the introduction (640 ms) while the landing fades out and the introduction fades in. The Orbit does not redraw on arrival. Browsers without view transitions simply show the next page.
- **Reduce Motion.** All movement becomes short opacity fades; delays are zeroed; the Orbit, ambient light and spinners are static; the page transition keeps its crossfade without travel.
- Reduced transparency and increased contrast are honoured.

## Member platform

[app/app/platform.css](../app/app/platform.css), only under `.app`. It follows the iOS app in dark mode: system black, dark-grey surfaces, compact titles, a docked tab bar on phones and a side bar from 960 px. Serif is for a few moments only: the welcome, a name on a profile, Concierge.

- **Navigation.** Phones: a docked tab bar of Today, Network, Search, Messages, Account (11 px labels, 52 px plus the safe area, hidden while typing). Gatherings, Plans and Concierge are reached from Today and Account. Each tab remembers its last screen in this tab's session; tapping the current tab at its root scrolls to the top. From 960 px: a centred grid with a 232 px side bar (the five places, Notifications, then Gatherings, Plans and Concierge quietly, a Create button and the account at the bottom).
- **Brand mark.** The Orbit alone, never the wordmark, at the top of the side bar: 34 px in a 48 px circle centred on the icon column, a link to Today, with a quiet hover circle and a 0.92 press. *Beta* sits beside it in 11 px tertiary text. Below 960 px the same mark (28 px) heads Today only, the way an app shows its mark on its home screen. Use `Orbit` from [brand.tsx](../components/brand.tsx); never redraw it.
- **Wide screens.** Messages are side by side from 960 px: a 340 px inbox that scrolls on its own, and the conversation beside it (the open one is highlighted; with none open, one quiet line). From 1200 px, Today and Network gain a 300 px right-hand column (upcoming gatherings and introductions on Network; on Today, its own secondary sections move there), and from 1100 px Account puts the membership card beside its settings. The column is fetched only when there is room for it and shows nothing when it has nothing to say.
- **Type scale.** Page titles 26, section titles 19, names and post text 15–16, secondary 13–14, tab labels 11, inputs 16.
- **Timeline.** Posts sit on hairlines, not cards: avatar, then `Name · marks`, a quiet line `@handle · time`, the text (long posts clamp with *Show more*), photos, then Reply · React · Save · Share as quiet icons. Reactions are private to the author, said in the picker.
- **Marks.** After a name, in this order: the verified seal (14 px, `--bubble` with a white check), then at most one role word: *Founder* in `--accent`, *Affiliate* in muted gold `#c9b27c`. Members show no word. A tap or hover on a mark explains it in a small popover. In the narrow right-hand column only the seal shows, so the name keeps its room. Use `Marks`, `Named` or `PersonRow` from [blocks.tsx](../components/app/blocks.tsx); never write the word by hand.
- **Loading.** Every screen has a skeleton of its own shape (`loading.tsx` with [skeletons.tsx](../components/app/skeletons.tsx)); no spinners. Actions update in place and roll back with a message if the server refuses. The five tab destinations are loaded in the background once a page settles and when Circles returns to the front; other pages load on hover or press.
- **Motion.** Press 100 ms (`--press`), small changes 180 ms (`--quick`), sheets and the composer about 300 ms; transform and opacity only; nothing moves under Reduce Motion.

- Colours are roles: `--label`, `--label-2`, `--accent` for links, `--bubble` for the main action and one’s own messages, `--danger`. Check contrast on both the page and a card.
- `:where(.app) a` resets links without weight. Never write `.app a`: it takes the colour from every button and mention.
- The public stylesheet is loaded too. Look for a class name there before using it.
- An empty section says what will appear and offers one way to begin. It never invents people, numbers or activity.
- A part that is turned off keeps its place in the navigation and says so in one calm line.
- “Beta” is one small mark beside the name, and nothing else.
- Dialogs are native `<dialog>` and never inside a paragraph.

## Invitation links

`/invite/…` ([invite-flow.tsx](../components/app/invite-flow.tsx)) uses the platform's sign-in panel under a faint blue light from above, like the landing, so it reads as Circles in Instagram's browser as much as in Safari.

- **Welcome.** The Orbit draws itself once, then a small uppercase eyebrow (*A personal invitation*), *You're invited.* in serif, two short lines, one primary action *Accept invitation →*, and the end date in fine print. Nothing on it uses the link up.
- **Three steps:** email, code, password. Each is a browser-history entry, so Back and Instagram's back arrow move between them. Three short bars show progress (the screen reader hears “Step 2 of 3”). The heading takes focus on each step.
- **Motion.** Each step arrives with the platform's spring (360 ms, transform and opacity); under Reduce Motion it fades for 160 ms instead. A busy button dims and says what is happening (*Creating your membership…*).
- **Codes.** One 16 px field with `inputmode="numeric"` and `autocomplete="one-time-code"`; six digits check themselves.
- **Ends.** An expired, withdrawn, used, unknown or paused link gets its own calm screen with the Orbit, one sentence and a way on (sign in or apply), never an error page.
- After the account exists, the member continues in the ordinary welcome: profile, membership card, Today.

## Emails

Emails have their own small system, with the same Orbit, serif and blue: see [Emails](EMAILS.md).

## Platform details

- `viewport-fit=cover` with safe-area padding; `svh` for the landing, `dvh` for the flow; `interactive-widget=resizes-content` so the keyboard resizes the layout.
- Hover styles only on `(hover: hover) and (pointer: fine)`; no tap highlight; `touch-action: manipulation` on controls.
- Each question is its own browser-history entry: Back (including the iOS edge swipe and Instagram's back arrow) moves between questions without reloading. After sending, Back leaves the flow.
- Drafts stay in this tab's session storage for 24 hours.

## Screenshots

Current renders (fictional data): [desktop](screenshots/chrome-home.png) and [phone](screenshots/iphone-home.png) landing, [introduction](screenshots/iphone-intro.png), [greeting](screenshots/iphone-greeting.png), [selection](screenshots/iphone-selection.png), [written answer](screenshots/iphone-written.png), [referral](screenshots/iphone-referral.png), [contact](screenshots/iphone-contact.png), [review](screenshots/iphone-review.png), [receipt](screenshots/iphone-received.png), [dashboard](screenshots/chrome-dashboard.png) and [detail](screenshots/chrome-detail.png). Before/after comparisons are in [screenshots/compare](screenshots/compare); Codex's originals are in [screenshots/before](screenshots/before). Regenerate with `CAPTURE=1` during the browser tests (see the README).
