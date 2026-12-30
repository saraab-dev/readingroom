# Maktaba

Maktaba is a changed version of [Folio](https://github.com/proclus381/folio), under the same licence. It has two ways in, over one collection. **Classic Folio** is the app as it always was. The **3D library** is a room with a
bookcase, an armchair, a desk and a speaker, in which Folio's own shelf and reader do their work. In the code, "Folio" is
that original part; its names for stored data (`folio-…`) stay, so nobody's books are lost. Books, places, marks,
bookmarks and settings are the same in both, because there is only one of each.

![The library](images/main.jpg)

## Running it

Nothing to build. Serve the folder and open it:

```
node tools/serve.mjs
```

| address | |
| --- | --- |
| `?classic` | straight into Classic Folio |
| `?library` | to the 3D library |
| `?dev` | without the service worker, for working on it |

Without either, it starts where you were last. Settings has *Begin at the door* (off: straight in) and *Less movement*.

## The website

`site/` is the home page; the app stands inside it, at `/app/`.

```
node tools/build-site.mjs            # puts both together in _site/, to upload as it is
node tools/serve.mjs 8090 _site      # to look at it
node tools/test/site.mjs             # links, hours, the way into the app, and the app without a network
```

Before it goes public, build it with its address and with where the source can be had (the licence asks for that):

```
SITE_URL=https://example.org/ SOURCE_URL=https://github.com/you/repo node tools/build-site.mjs
```

It needs https, or browsers won't keep the app for offline use. Books stay in the visitor's browser under the site's address:
moving to another address later leaves them behind, so choose the address first.

## How it fits together

| | |
| --- | --- |
| `js/front.js` | the door, the way between the two, what happens when 3D can't be had. The only part always loaded |
| `js/room/library.js` | where you are, the way from one place to the next, what can be touched |
| `js/room/host.js` | lets Folio's shelf and reader work inside the room: which camera, where the book lies |
| `js/room/world.js`, `materials.js` | the room as three.js draws it |
| `js/room/plan.js`, `house.js`, `furniture.js`, `soft.js`, `things.js`, `kit.js` | its measurements and its geometry, all made in code |
| `js/room/mybooks.js` | your books as seen from across the room |
| `js/room/signs.js`, `css/room.css` | the cards and buttons |
| `js/room/mood.js`, `moodpanel.js`, `weather.js` | the hour, the view, the weather, lamps, walls, wood; the panel to choose them; rain and snow |
| `js/room/desk.js`, `handwriting.js` | notebook, pen cup, sticky notes; writing in the notebook by hand |
| `js/audio.js`, `js/listen.js` | the player, its controls |
| `js/studystore.js` | where notes and recordings are kept |

**Two canvases.** The room is drawn behind Folio's canvas, which is clear wherever there is no book. Folio keeps its own
coordinates and camera; `host.js` holds the map between them. So reading, zoom, search, pens and page turning are the
original code, not copies.

**Hooks in the original files** are few, and do nothing while `app.host` is null (Classic Folio): `main.js` (camera angle, drawing,
frame, keys, audio files dropped), `reader.js` (opening, closing, choosing a pen), `reader-fit.js` (the margins), `backup.js`,
`ui-panel.js` (one section in Settings).

**Independent states.** Place (`library.place`), chair or table (`library.seat`), the open book (`app.reader`), the player
(`front.player`) and the notes (`front.notes`) don't know of each other. That is why the sound goes on wherever you go.

## What is kept, and where

Everything stays in this browser. Nothing is sent anywhere.

| | |
| --- | --- |
| `folio-library` (IndexedDB) | books, marks: as before, its layout unchanged |
| `folio-study` (IndexedDB) | notebook pages, sticky notes, recordings |
| `folio.draft.*` (localStorage) | what is being typed, until it is safely in the database |
| `folio.listen` | the recording, its position, volume, speed, repeat |
| `folio.mood` | how you like the room |
| `folio.place`, `folio.seat`, `folio.door`, `folio.motion` | where to begin, and how |

Notes belong to a book by its id and to a page by its number. A removed note can be brought back with *Undo*. Settings →
backup takes notes and recordings along.

**Books:** what Folio has always taken: PDF, EPUB, TXT, Markdown and the XML of scholarly editions (TEI). **Recordings:** MP3, M4A/M4B, AAC, WAV, Ogg, Opus, FLAC, as far
as the browser plays them; each is tried before it is added.

## The room as you like it

The sun button in the main room and by the speaker, or Settings → *3D library*, opens **Your room**: seven hours (one follows
the clock), five views, four kinds of weather, lamps, lamplight, walls and wood.

The day's light and the lamps' are baked apart, so an hour is mostly two strengths and a sun: `TIMES` in `mood.js`. A view is
painted once in `paintView`, when it is chosen. To add one: a line in `CHOICES`, and its painting. A page being read takes a
little of the hour's light (`page: [brightness, warmth]`), never so much that it is hard to read.

## Writing by hand

The notebook's tools: type, pen, pencil, rubber, four inks, undo and redo. Strokes have the shape Folio's own ink has
(`js/ink.js`) and are kept with the page (`page.ink`), as parts of its width, so they are right at any size. A stylus writes at
once; from then on fingers leave no ink. *Undo* goes back as far as the page was opened.

## Sticky notes and the notebook by itself

A sticky note lies beside the book, or on its page: `on: { u, v }` in `folio-study` says where. On the page it is drawn into
the page's ink layer (`js/ink.js`, `drawOver`), so it turns and zooms with it, and `noted` in `js/bookmats.js` keeps the print
from showing through (up to twelve notes on a page). On a phone there is no room beside the book, so all its notes are on the page.

*Notebook* in the main room opens the notebook without a book. Its pages have `book: null` and are listed under *On no book*.

## Phones and tablets

`library.tall` (a phone, or a tablet held upright): the notebook lies over the book, the buttons stand above Folio's tools.
`library.low` (a phone on its side): the notebook is held up flat. While an on-screen keyboard is up, the notebook is held
above it (`desk.js`, `lay`).

## The places

| | |
| --- | --- |
| ![The door](images/door.jpg) The door | ![The bookshelf](images/shelf.jpg) The bookshelf |
| ![In the chair](images/chair.jpg) In the chair | ![At the table](images/table.jpg) At the table |
| ![The notebook](images/notebook.jpg) The notebook | ![Listening](images/listen.jpg) Listening |
| ![Dusk over a courtyard](images/dusk.jpg) Dusk over a courtyard | ![Your room](images/night.jpg) Choosing the hour |
| ![By hand](images/pen.jpg) Writing by hand | ![On a phone](images/phone.jpg) On a phone |
| ![An Arabic book](images/arabic.jpg) An Arabic book, read from the right | ![Classic Folio](images/classic.jpg) Classic Folio |

## Changing the room

The light is worked out beforehand and kept per vertex in `assets/room/light.bin` (day) and `lamps.bin`. After any change to the geometry or the lamps:

```
node tools/bake.mjs 6      # quick, to look at
node tools/bake.mjs 32     # for keeps
node tools/build-sw.mjs    # the offline list and version; after every change to the app
```

`node tools/textures.mjs` paints the rug, cloth, yarn, leather and garden again (needs ffmpeg). `tools/test/look.html` shows the room alone.

## Testing

```
node tools/test/journeys.mjs
```

Needs Chrome. It walks through Classic Folio, chair, desk, listening, the room's choices, writing by hand, an Arabic book, a sticky note on a page, the notebook by itself, and things going wrong, and checks what is saved.

## Known limits

- A note keeps its page by number. Setting a text book in another type or size moves its pages, and the note stays at the number.
- Notes of a deleted book are kept, and listed as belonging to a book that is no longer here.
- The room itself is kept for offline use only once it has been visited; then all of it is. Classic Folio works offline from the start.
- Without WebGL, or if the graphics chip gives up, Maktaba goes to Classic Folio and says so.
- Safari's private windows don't let a page keep files, so books can't be added there. An ordinary window is fine.
