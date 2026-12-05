# C30: the critic loop for the front page gallery

Each round ran three critics in parallel. Each critic was a fresh subagent: it had not seen an earlier round and did not take the shots. Each got the five image files, the gallery rendered on `/` and `/it/` at 1440 and 390 wide, the task's Goal and its steps 1 to 3, and a written account of how every capture was made, with the recording and scripts to check it against.

- Lane A: real and true.
- Lane B: range and appeal.
- Lane C: legibility and composition.

A must fix is anything that breaks a lane's rules, an unreadable card, a crop that hides the point, or an image a critic can show is weaker than an available alternative. Polish is a preference. Polish was collected and not applied mid loop.

Result: the loop stopped after round 3, the second clean round in a row. The closing round applied one agreed polish item, and a fresh Lane A pass on the changed image found no must fix.

## What the critics looked at

All five images, all four gallery renders, the terminal recording (`session-cold.raw`), the exact prefix replayed (`screen1.raw`) and a text dump of the whole session's terminal buffer, the capture scripts, and the captions and alt text in the shipped config. Lane B also opened every shipped Gather query, the empty Moderated content view and the raw preview output, to test whether a stronger alternative existed.

## Round 1: not clean

**Lane A: clean.** It checked the terminal image line by line against the buffer dump and found nothing retyped, invented or reordered. `screen1.raw` is a byte exact prefix of the recording. Polish: the terminal stops before `Server listening`, so "and it's live" is not shown. The end of the run holds an ERROR line (`JWT_SECRET is not configured`) and warnings, so the first screen is the right choice. Also polish: the caption says "stage" where the list says Status.

**Lane B: two must fix.**
- `gather-builder.webp`: the clip ran the whole main column, but the form fields stop at about 60 percent of the width. The card was 40 percent blank and its text too small. Fix: clip to the form column.
- `admin-content.webp`: the Operations column (Edit, Revisions, Delete links) took about 40 percent of the width. It drowned the status pills, which are the point. Fix: crop just after the Updated column.
- Polish: the terminal never reaches "live". The English header wraps at 1280. All three added drafts are about Italian.

**Lane C: clean.** Every file is within budget. Polish:
- Gather: blank right side, and the bottom edge cuts a heading.
- Admin: the Operations column competes with the pills.
- `front-it`: the bottom edge cuts a tile's text.
- The terminal could be recorded narrower.

**What changed.** Reshot only the two named images.
- Admin clip now ends just before the Operations column.
- Gather clip now ends 40 CSS px right of the form fields.
- Both are kept at native width (1364 and 1346 px) rather than upscaled to 1600.
- The narrower admin crop then showed only Unpublished rows. Two shipped items were opened and saved again unchanged on the local stack, so the top rows mix page, news and blog with Published and Unpublished.

## Round 2: clean

**Lane A: clean.** The terminal is verbatim again, all 28 rows. Polish:
- The caption says "live" but the run is still starting.
- The caption says "stage" where the list shows Status.
- The gather image's bottom edge cuts through the second sort's "Descending".

**Lane B: clean.** It named the gather builder the weakest image. No available alternative beats it: every shipped query has no filters and one sort, and the preview is a raw table of every column. Polish:
- Start the gather clip at Filters.
- Admin dates wrap to three lines.
- The Italian caption 3 wraps.

**Lane C: clean.** Polish:
- Terminal text is small at 1x.
- Admin and gather appear at a larger scale than the front shots.
- Admin has a 65 px gutter and tall rows.
- The gather card shows only one filter.
- The English header wraps.

**What changed.** Nothing.

## Round 3: clean

**Lane A: clean.** The terminal is verbatim. Nothing from the never show list appears in any image; the recording's only error lies outside the crop. Polish:
- The gather bottom edge cuts the second sort's glyphs.
- "Live" and "stage", as before.

**Lane B: clean.** Gather is again the weakest, and again no available alternative beats it. Polish:
- Start the gather clip higher, to show the query's label.
- Admin rows are tall.

**Lane C: clean.** Polish:
- Card 1 text is about half the size of cards 3 and 4.
- Tight bottom margin on the terminal.
- A coloured prompt would make the commands stand out.
- Admin rows are tall.

**What changed.** Nothing. Two clean rounds in a row: the loop stopped.

## Closing round

**Polish the lanes agreed on.** The gather image's bottom edge cut through a control. Lane C raised it in round 1, and Lane A in rounds 2 and 3.

**Applied.** The gather clip now ends just below the sort block, at "Add sort", so both sorts show in full and nothing is cut.

**Polish not applied, and why:**
- **English header wraps.** Raised by Lane B in round 1 and Lane C in rounds 2 and 3. A capture at 1440 wide shows the same two row header, because the header has a maximum width, so no viewport change fixes it. It is how the site really renders.
- **Where the gather clip should start.** Lanes disagreed. Lanes B and C in round 2 said start at Filters. Lane B in round 3 said start higher, at the label.
- **Single lane items, not applied:**
  - terminal width, prompt colour and bottom margin;
  - the admin gutter;
  - the `front-it` bottom edge;
  - the Italian caption wrap.
- **"And it's live" and "stage".** These captions are fixed by the task, and the alt text says exactly what each image shows.

**Fresh Lane A pass on the changed image: clean.**
- The image comes from the live builder, filled through its own controls, with no retouching.
- Its content is real, and nothing from the never show list appears.
- Both sorts are now whole, and the bottom edge cuts nothing.
- Captions and alt text match in both languages.
- Polish, not applied: the alt text could also name the sorts. The status value shows as the raw "1".

No must fix, so the loop did not reopen.

**Rounds:** 3, plus the closing round. **Stop reason:** two clean rounds in a row (rounds 2 and 3).
