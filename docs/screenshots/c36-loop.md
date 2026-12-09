# C36: the critic loop for the front page carousel

Each round ran three critics in parallel. Each critic was a fresh subagent: it had not seen an earlier round and did not take the shots. Each got every candidate image (decoded from the WebP that would ship), the carousel rendered on `/` and `/it/` at 1440 and 390 wide and after one press of the next button, the task's Goal and its steps 1 to 5, a note of how every candidate was captured and from which URL, and the live sites to check against, read only.

- Lane A: real and safe.
- Lane B: wow.
- Lane C: legibility and craft.

A must fix breaks a lane's rules, is unreadable, or is an image a critic can show is weaker than an available alternative for a stated reason. Polish is a preference. Between rounds only the slides named in a must fix were reshot or swapped; polish was collected for the closing round.

## The candidates

Every candidate is one 1440 by 900 viewport at device scale 2, light scheme, captured by Playwright Chromium (headless: no scrollbar, no browser chrome, no cursor), resized to 1600 by 1000 and encoded as WebP.

| file | page |
|---|---|
| front-it, front-en | this site's front page in Italian and in English |
| puro-home | AgriturismoPuro home, the hero |
| puro-first-look | AgriturismoPuro home, the "A first look" photos |
| puro-chinese | AgriturismoPuro home in Chinese |
| puro-photos | AgriturismoPuro photos page |
| puro-house | AgriturismoPuro house page |
| puro-location | AgriturismoPuro location map |
| ritrovo-conferences | Ritrovo upcoming conferences (local demo, its own content) |
| ritrovo-cfps | Ritrovo open calls for papers |
| ritrovo-topics | Ritrovo topics |
| travel-trips | Travel trips listing |

Looked at and not made candidates: the Ritrovo home and conference pages ("No comments yet", an empty state); Ritrovo in the dark scheme (white boxes, low contrast); Travel's home (short, a blank band below the footer) and trip pages (no public photos; the plan is "shared with family"); AgriturismoPuro's Around Barga page (OpenStreetMap tiles from another origin), reviews page (an empty state), amenities page (a text list). No other site on the cluster is built on Trovato with its own first party theme: the excluded five aside, `trovato-bench-b5` is a benchmark pod and `editorial-demo` is empty.

## Round 1: not clean

Pick under review: front-it (front-en on `/it/`), puro-home, ritrovo-conferences, puro-first-look, travel-trips, puro-chinese.

**Lane A: one must fix.**
- Must fix, travel-trips: the slide shows a family's upcoming absence from home (the next trip, its dates and place) on a page whose trip plans are kept for family, and it is plain text cards with no imagery.
- Must fix if ever promoted, puro-location: the map is served by the site but is an OpenStreetMap and OpenTopoMap rendering, so not the site's own pixels.
- Polish: "a first look inside" does not fit the outdoor mountain photo; the Chinese slide's alt text says "all in Chinese" though the PURO wordmark stays in Latin script; the Ritrovo alt text says "format" where the filter reads "Online only"; PURO's own hero arrows sit at the slide edges; the Ritrovo dates will age.

**Lane B: two must fix.**
- Must fix, puro-chinese: the same hero photo as puro-home in the same framing, so two of six slides look identical. Stronger: the same Chinese page after one press of the hero's own Next photo button, a sunlit brick lattice facade no other slide uses.
- Must fix, travel-trips: a narrow column of text cards in a plain theme; puro-photos is plainly stronger.
- Ranking: puro-home, puro-first-look, puro-photos, ritrovo-conferences, puro-chinese (reshot), puro-location, puro-house, ritrovo-topics, ritrovo-cfps, travel-trips. Opener after slide 1: puro-home. Proposed order: front, puro-home, ritrovo-conferences, puro-first-look, puro-photos, puro-chinese.
- Polish: PURO's hero arrows; Ritrovo's unstyled Search button; slide 1 looks like the page around it.

**Lane C: two must fix.** It drove the carousel on the local site with Playwright: mouse, keyboard, real touch swipes at 390, JavaScript off, reduced motion, layout shift (0 at both widths), slide width (fills the strip exactly), file sizes (all in budget), no off origin requests.
- Must fix, the script: after a long jump the counter and dots counted through every slide passed ("6 of 6", "1 of 6", "2 of 6" and on to "6 of 6" over 1.2 s), and the counter is read aloud.
- Must fix, text slides unreadable at 390: a 1440 capture is shown at a quarter of its size on a phone. Proposed fix: a picture element with phone captures.
- Polish: PURO's hero arrows; lazily loaded slides can show an empty box after quick presses; with JavaScript off nothing shows there is a next slide; dots are 24 pixels wide; small labels are soft at 1440.

**What changed.**
- travel-trips cut (Lanes A and B), replaced by puro-photos, in Lane B's order.
- puro-chinese reshot on `/zh/` after one press of the hero's Next photo button; its alt text rewritten for the new photo.
- The script holds the slide it is moving to while a button, dot or key moves the strip, and shows only that slide until the strip arrives. A test now proves the counter names only the destination during a smooth jump.
- Phone legibility: not changed, and the reason recorded for the next round. Step 3 requires one viewport for every slide, so text inside a desktop capture cannot be read at 358 pixels whatever the capture; per device images break that rule, and the gate refuses source and srcset in the gallery so the file shown is always the file checked. Lane C's position: the text slides are unreadable on a phone. This run's position: on a phone the carousel's caption, counter and controls must be readable, each slide must read as a picture of the site, and a tap opens the full image; the pick leans on photo slides for that reason. Round 2 critics were told this reading and asked to show a slide that fails it.

## Round 2: not clean

Pick under review: front-it (front-en on `/it/`), puro-home, ritrovo-conferences, puro-first-look, puro-photos, puro-chinese.

**Lane A: clean.** It reshot every picked page live and compared it with its candidate (a pixel difference at resampling noise), searched each page's text for the never show list, and checked the served captions against the config.
- Polish: slide 1's captions say "This site" without naming it (a must fix on a strict reading, the lane said); Ritrovo's text is drawn in a font loaded from Google Fonts; Ritrovo's dates will age; "a first look inside" does not fit the outdoor photo; puro-first-look cuts the next heading's line at its bottom edge; puro-photos alt text says each photo has a caption though the dining row's captions are below the frame; Ritrovo's unstyled Search button.
- Kept out: puro-location (a third party map rendering), travel-trips (a family's travel plans).

**Lane B: clean.**
- Ranking: puro-chinese, puro-home, puro-photos, puro-first-look, puro-house, puro-location, ritrovo-conferences (low on beauty, essential for range), ritrovo-topics, ritrovo-cfps, travel-trips. Opener after slide 1: puro-home.
- Polish: four of five free slides are PURO, so cut puro-first-look and ship five (front, puro-home, ritrovo-conferences, puro-photos, puro-chinese); PURO's hero arrows; puro-home's hazy sky; Ritrovo's Search button and dates.
- Looked for stronger pages and found none: Ritrovo speakers (invented people's names), PURO favourites (shows a phone number), Travel home (blank band), Ritrovo this month (weaker).

**Lane C: one must fix.** It drove everything again, the counter sampled every frame through jumps, mid scroll redirects and rapid clicks: the counter and dots now only ever show the destination or the resting slide.
- Must fix, every slide's link: no visible focus ring. The link was inline and exactly the strip's size, and its ring sat outside it, where the scrolling strip clips it.
- Polish: Tab passes all six slide links before the controls; with JavaScript off nothing shows there is a next slide; PURO's hero arrows; puro-first-look's heading tight under the compact header; the front pages cut a card row at the bottom edge; on touch the next button keeps its hover colour.
- The phone reading held: caption and counter are 14 pixels and readable at 390, and every slide reads as a picture of its site.

**What changed.**
- The slide link is a block the size of its image, with its focus ring drawn 3 pixels inside it. A test now tabs to a slide link and checks the ring is visible and inside the strip; it fails with the ring outside.

## Round 3: not clean

Pick under review: unchanged from round 2.

**Lane A: clean on the pick.** It recaptured the picked pages live and matched them, logged every origin each page loaded, and confirmed the served files are byte for byte the worktree's.
- Must fix, on candidates that are not picked and stay out: puro-location (a third party map rendering; the capture note that called it the site's own image was corrected) and travel-trips (a family's whereabouts).
- Polish: Ritrovo's grey Search button and Google Fonts; "a first look inside" against an outdoor photo; puro-photos alt text claims captions the frame cuts off; "the same page in Chinese" over a different photo than slide 2; slide 1's captions say "This site".

**Lane B: clean.** The same six in the same order. Opener after slide 1: puro-home. Ranking: puro-chinese, puro-home, puro-first-look, ritrovo-conferences, puro-photos, puro-house, puro-location, ritrovo-cfps, ritrovo-topics, travel-trips. It tried four more hero photos (one shows a person, one is a third hero layout), Ritrovo's topic and speaker pages (an internal subtitle, invented names) and found nothing stronger.
- Polish: range (four of five free slides are PURO, for want of anything as strong); PURO's hero arrows, which it judged unfixable without editing the page.

**Lane C: one must fix.** Counter and dots sampled every 25 ms, layout shift 0, touch, reduced motion, JavaScript off and every focus ring all passed.
- Must fix, previous and next: pressing next to the last slide disabled the button under the keyboard focus, which fell to the page, and the next Tab left the gallery.
- Polish: the hover colour sticks after a tap; nothing peeks in with JavaScript off; PURO's hero arrows; puro-first-look's heading tight under the compact header; Ritrovo's Search button.

**What changed.**
- The ends are marked `aria-disabled` instead of `disabled`, and a press there does nothing, so the button keeps focus. A test presses next past the end and previous past the start and checks focus stays on the button.

## Round 4: not clean

Pick under review: unchanged.

**Lane A: clean.** Every picked slide matched its live page; every image on the PURO and trovato pages came from the site's own origin.
- Polish: "a first look inside" against the outdoor photo, and its bottom edge cuts a list line; puro-photos alt text claims captions the frame cuts off; Ritrovo's Google Fonts, grey Search button and dated listings; slide 1's captions do not name the site; "the same page in Chinese" beside a different hero photo.
- Never to be picked: travel-trips, puro-location.

**Lane B: clean.** The same six in the same order. It looked again for range (Ritrovo's similar, about and speakers pages, PURO's favourites and rooms, Travel's now and trip pages) and found empty states, a phone number, or nothing stronger.
- Polish: puro-photos repeats puro-first-look's interiors; the PURO rooms section is a different layout but not clearly prettier; puro-first-look's bottom edge.

**Lane C: one must fix.** Previous and next now keep focus at both ends; counter, dots, touch, reduced motion, JavaScript off, focus rings, layout shift and screen reader names all passed.
- Must fix, the strip's key handler: from a focused slide link the arrow keys moved the strip, so focus sat on a slide out of view and Enter opened that one.
- Polish: slides 4 to 6 can arrive as an empty box on a slow network after a dot jump; nothing peeks in with JavaScript off; hover sticks after a tap; dot names could say the site; puro-first-look's framing; small text at 1440 (accepted under the one viewport rule).

**What changed.**
- From a slide's link, the arrow keys, Home and End move the strip and carry focus to the link of the slide now showing. A test presses them from a link and checks the counter, the slide in view and the focused link.

## Round 5: clean

Pick under review: unchanged.

**Lane A: clean.** Every picked slide matched its live page; the trovato.rs and PURO pages requested nothing from another origin.
- Polish: Ritrovo draws its text in a Google Fonts face (a font the browser draws, not a third party rendering, the lane ruled); "a first look inside" against the outdoor photo; puro-photos alt text claims captions the frame cuts off; "the same page in Chinese" is ambiguous; slide 1's captions do not name the site.
- Never to be picked: travel-trips, puro-location.

**Lane B: clean.** Opener after slide 1: puro-home. Ranking: puro-home, puro-chinese, puro-first-look, puro-photos, ritrovo-conferences, puro-house, puro-location, ritrovo-topics, ritrovo-cfps, travel-trips.
- Polish: move puro-chinese to fourth so the two photo grids and the two heroes never sit side by side; PURO's hero arrows; Ritrovo's Search button; the PURO rooms section as an optional alternative to puro-photos, not clearly prettier.

**Lane C: clean.** Everything in the lane passed, including the keys and Enter on a slide's link, a Tab walk with a ring at every stop, the accessibility tree, and lazy slides on a slow network.
- Polish: PURO's hero arrows; hover sticks after a tap; the dot comment claims a 44 pixel target where the dot is 24 wide; nothing peeks in with JavaScript off; puro-first-look's framing.

**What changed.** Nothing.

## Round 6: clean

Pick under review: unchanged. The second clean round in a row, so the loop stopped here, after 6 of at most 8 rounds.

**Lane A: clean.** Live recaptures matched every picked slide; the PURO and trovato pages requested nothing from another origin.
- Polish: Ritrovo's Google Fonts and dated listings; "a first look inside" against the outdoor photo; puro-photos alt text claims captions the frame cuts off; slide 1's captions do not name the site.
- Never to be picked: travel-trips, puro-location.

**Lane B: clean.** Opener after slide 1: puro-home. Ranking: puro-chinese, puro-home, puro-photos, puro-first-look, puro-location, ritrovo-conferences, puro-house, ritrovo-topics, ritrovo-cfps, travel-trips.
- Polish: cut puro-first-look and ship five, for range; Ritrovo's Search button and dates. It found Ritrovo's similar page answering "Page not found" and nothing stronger anywhere.

**Lane C: clean.** Everything passed again, a Tab walk of 14 stops with a ring at each, contrast 7.7 light and 9.1 dark.
- Polish: slides 4 to 6 as an empty box after a jump on a slow network; nothing peeks in with JavaScript off; 15 tab stops in the gallery; dot names; PURO's hero arrows.

## Closing round

The polish the lanes agreed on, applied:
- puro-first-look reshot 40 pixels higher: the heading clears PURO's compact header and the bottom edge falls between two rows of the list below (Lanes A, B and C, rounds 2 to 6). Its caption lost "inside" (Lane A, every round).
- Slide 1's captions name the site: "trovato.rs, this site in Italian" and "trovato.rs, questo sito in inglese" (Lane A, rounds 2 to 6).
- puro-chinese's caption says "its home page in Chinese" (Lane A, rounds 3 to 5).
- puro-photos alt text says only the living room photos show their captions (Lane A, rounds 2 to 6); ritrovo-conferences alt text says "online only" where it said "format" (Lane A, round 1).
- The slides beside the one showing load ahead, and a jump starts loading its target before the strip moves, so the target is on its way when the strip arrives (on a slow network it may still be loading), while slides far from the one showing wait and the served HTML keeps `loading="lazy"` as the gate requires (Lane C, rounds 1, 4 and 6).
- With scripting off the next slide peeks in at 92 percent, under `@media (scripting: none)` so the width never changes when the script arrives (Lane C, every round).
- The button hover colour applies only where there is a real hover (Lane C, rounds 2 to 5).
- Only the showing slide's link is a tab stop, and each dot is named by its slide's caption (Lane C, rounds 2, 4 and 6); the dot's CSS comment now gives its real 24 by 44 size (Lane C, round 5).

Not applied, with the reason:
- PURO's own hero arrows in puro-home and puro-chinese (every lane, most rounds): hiding them for the capture would edit the page, which breaks Lane A's rule that every pixel comes from the running site. Lane B in round 3 reached the same view; the carousel's own controls sit clearly below the slide.
- Cutting puro-first-look for range (Lane B in rounds 2 and 6) against keeping it (Lane B in rounds 1, 3, 4 and 5): the lane did not agree with itself, so the six stayed.
- Moving puro-chinese to fourth (Lane B, round 5) against keeping it last (Lane B, rounds 2, 3, 4 and 6): kept last.
- Ritrovo's grey Search button and Google Fonts: they are Ritrovo's own, and changing Ritrovo is out of scope. Its listing is dated 2026-12-09 and will age; reshoot it when it does.

**Closing Lane A pass on the changed slides: clean.** The reshot puro-first-look matches the live page; captions and alt text match in both languages and every caption names its site in at most 7 words; the served files are byte for byte the worktree's. Polish noted and left: Ritrovo's font and dates, and "a first look" repeating the section heading.
