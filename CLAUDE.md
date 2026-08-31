# Who's Bringing What

A shared checklist for group trips and parties: who's coming, who's bringing
what, what to do while you're there, how people are travelling, and who owes
whom.

## Shape of the codebase

This is a **single-file app**. Everything — markup, CSS, and all application
JavaScript — lives in `index.html`. There is no build step, no bundler, no
framework, and no test suite. Open the file in a browser and it runs.

The only other file is `config.js`, which holds the Supabase project URL and
the anon (publishable) key as `window.WBW_CONFIG`. `index.html` reads it into
`CONFIG` at boot. If those keys are absent the app falls back to **demo mode**:
events are seeded and kept in `localStorage`, and nothing is shared between
devices. That fallback is deliberate — keep it working.

When you change behaviour, change it in `index.html`. Resist the urge to split
the file into modules; the single file is the point, and it is organised by
banner comments (state, cloud sync, helpers, actions, views, wiring, boot).

## Deployment

Pushing to `main` auto-deploys to **https://whos-bringing-what.vercel.app** —
that is the URL people actually use, and the one to check after a change. A
GitHub Pages build of the same repo also exists, but it is not the link that
gets shared; don't treat it as the live site.

## Data model

Each event is **one JSON blob** stored in a single Supabase `events` row:

```
events: id (text, pk) | data (json — the whole event) | updated_at (timestamptz)
```

The blob looks like `{ id, name, startDate, endDate, where, when, attendees[],
items[], expenses[], travel{}, ideas[] }`. There are no other tables, no joins,
and no per-field columns. `cloudLoad()` selects every row and maps it to
`r.data`; a realtime subscription on the `events` table re-runs that load
whenever anything changes.

## Writes go through `mutate()`

**Every change to an event must go through `mutate(fn, opts)`.** Because the
whole event is one row, two people editing different tabs would otherwise
clobber each other. `mutate()` avoids that with a read-modify-write: it applies
`fn` locally for an optimistic render, then re-reads the row from Supabase and
**replays the same `fn`** against that fresh copy before writing it back. So
someone saving a travel plan can't wipe another person's items, RSVP, or
expenses.

The consequence to remember: **`fn` is called more than once**, so it must be
free of side effects beyond mutating the event it is handed. In particular,
**generate ids, timestamps, and anything else non-deterministic _before_
calling `mutate`**, then close over the finished object:

```js
const item = { id: uid(), title, note, broughtBy: null };   // built first
mutate(e => { itemsOf(e).push(item); }, { clear: ["it-title", "it-note"] });
```

Calling `uid()` inside the callback would mint a different id on the replay and
write a duplicate row into the blob. `addItem`, `addComment`, `addExpense`, and
`addIdea` all follow the build-then-mutate pattern; match it.

## Event wiring: no inline handlers

There are **no inline `onclick` attributes** anywhere. Instead:

- Buttons carry `data-act="..."` (plus `data-id`, `data-open`, `data-tab`, etc.),
  and a single delegated `click` listener on `document` switches on `data-act`.
- Forms carry `data-form="..."`, and one delegated `submit` listener switches on
  `data-form`, calling `e.preventDefault()` first.

Both switches live together under the "Events wiring" banner near the bottom of
the file. Adding an interaction means adding a `data-act` (or `data-form`) case
there — never an inline handler, which would break on the next re-render anyway.

## Rendering

`render()` is a full replace: it rebuilds the entire view as an HTML string and
assigns it to `#app.innerHTML`. There is no diffing and no component state.

Because a realtime update from someone else can trigger a re-render at any
moment, `render()` wraps the swap in `snapshotForm()` / `restoreForm()`, which
preserve the values of every `#app` input/select/textarea that has an `id`, plus
which element had focus and where the caret sat. That's what stops another
person's edit from eating your half-typed comment.

Two rules follow: **give every form control a stable `id`** or it won't survive a
re-render, and clear fields you *want* emptied by passing them through the
options — `mutate(fn, {clear:["it-title"]})` — rather than by touching the DOM.

## Tabs

The event view has four tabs — **Bringing / To do / Travel / Costs** — and their
canonical order lives in one place:

```js
const TAB_KEYS = ["bringing","todo","travel","costs"];
```

The tab bar, the arrow-key navigation, `setTab()`, and boot-time restore all
read from it. Add or reorder tabs there, not in the view functions.

## Comment threads

Threads hang off individual objects inside the event blob: an item, an idea, or
an expense each get a `comments[]` array (`{id, by, body, at}`), resolved by
`findCommentable(ev, kind, id)`.

This is fine while threads stay short. But every comment is rewritten on every
save, and each new comment reloads the entire event for everyone. **If threads
start growing, move them to their own `messages` table with its own realtime
subscription** rather than letting the blob keep inflating.

## Identity

There is **no auth, by design**. You type a first name, it's kept in
`localStorage`, and that string is your identity — it's what `broughtBy`,
`paidBy`, and comment authorship record. Ownership checks (only the author can
delete their comment) compare names, so they are a courtesy, not a security
boundary. Anyone with the link can edit anything.

`submitName()` does handle the one collision that matters socially: if the name
you type already belongs to someone in the event, you're asked whether you're
that person before you take over their claims.

Don't add accounts, logins, or row-level security without checking first — the
zero-friction "open the link, type your name, you're in" flow is the product.

## Sharing

Invite links are `<page-url>#e=<event-id>`. Boot parses that hash and opens
straight into the event.
