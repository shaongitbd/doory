# Stock media

## What it does

Lets people search free stock photos from the editor's Photos panel and the page background, and free stock
videos from the Videos tool ([below](#videos)). Each provider with a
key appears as its own tab, and an "All" tab searches several providers at once. Searches go through the API, so
your keys never reach the browser, and results are cached.

## Requirements

A free API key from each provider you want to offer. The providers currently supported, by name in
`STOCK_PROVIDERS`, are `unsplash`, `pexels`, `pixabay` and `library` (your own photo archive, [below](#your-own-photo-archive)). Each has its own key setting, listed in
[configuration.md](../self-hosting/configuration.md#stock-media).

## Turn it on

Set the key of each provider you want and restart the services. A provider without a key doesn't appear.

```ini
PEXELS_API_KEY=...
```

Optionally choose the order of the tabs, what the "All" tab searches, and which tab opens first:

```ini
STOCK_PROVIDERS=pexels,pixabay,unsplash
STOCK_ALL_PROVIDERS=pexels,pixabay
STOCK_DEFAULT_TAB=all
```

## Rate limits and caching

Every provider limits calls per key. Doory can count calls against a limit you set, shared by all users:

```ini
STOCK_PEXELS_RATE=200/h
```

Without a limit, Doory pauses a provider only when it answers `429` or reports that its quota is used up. Use the
limit published in your provider account. Search results are cached for `STOCK_<PROVIDER>_CACHE_SECONDS`.

Limits and caching only work across workers when they share a cache. Docker and the manual guide use the database
cache (`CACHE_URL=dbcache://doory_cache`); the default `locmem` cache is for development only.

## Settings

See [Stock media in configuration.md](../self-hosting/configuration.md#stock-media).

## Check it works

Open a design, go to **Photos** and search. One tab appears for each provider with a key.

## Troubleshooting

- **A tab is missing:** its key is empty, or the provider isn't in `STOCK_PROVIDERS`. For `library`, `LIBRARY_URL` must also be a plain `https://` address.
- **Library photos don't load or import:** their `thumb_url` or `url` isn't on the same host as `LIBRARY_URL`, so Doory drops them.
- **A tab stops returning results:** the provider was paused after `429`. Check the API log, and lower its
  `STOCK_<PROVIDER>_RATE` or raise its cache time.
- **The "All" tab is slow:** lower `STOCK_ALL_TIMEOUT_SECONDS` or search fewer providers (`STOCK_ALL_PROVIDERS`).

## Your own photo archive

The `library` provider adds a tab that searches a photo archive you run yourself (a club's shared photos, a
company's media library). The archive only has to answer two JSON requests; Doory sends `Authorization: Bearer
<LIBRARY_KEY>` with each. Turn it on with `LIBRARY_URL`, `LIBRARY_KEY` and, if you set `STOCK_PROVIDERS`, add
`library` to it; `LIBRARY_LABEL` names the tab. Use an `https://` address on the default port, for example
`https://photos.example.com/doory`.

- `GET <LIBRARY_URL>/search?q=<text>&page=<n>&per_page=<n>` answers `200` with
  `{"total": 123, "results": [PHOTO, ...]}`. An empty `q` means the newest photos; `per_page` is at most 30.
- `GET <LIBRARY_URL>/photos/<id>` answers `200` with one `PHOTO`, or `404` when it doesn't exist or isn't shared.
- A wrong or missing key gets `401`. An archive that wants fewer calls answers `429` with `Retry-After`.

```json
{"id": "a1B2-c3", "width": 4000, "height": 3000,
 "thumb_url": "https://photos.example.com/t/a1B2-c3?sig=...", "url": "https://photos.example.com/o/a1B2-c3?sig=...",
 "author": "Ada Lovelace", "title": "Harbour at dawn", "page_url": "https://photos.example.com/p/a1B2-c3"}
```

`id` is 1 to 64 letters, digits, `_` or `-`. `thumb_url` (about 400 px on the long side) and `url` (at most 4000 px)
must be `https://` on the same host as `LIBRARY_URL`; a photo with any other address is left out. Both can be signed
addresses that expire, as long as they work for at least an hour and need no cookie: the browser loads the
thumbnails directly, and the server downloads `url` once, when someone picks the photo. `title` and `page_url`
are optional; `page_url`, when given, is kept as the photo's source link. A picked photo is saved to the person's
uploads, credited "Photo by `author`".

## Videos

The **Videos** tool in the editor can search free stock videos from Pexels and Pixabay. It needs the server to
[take video](../self-hosting/video.md) (ffmpeg). A clip someone picks is downloaded by the server, made
web-ready like an upload, and stored in their uploads with its credit. Clips are never hotlinked.

Video searches use keys of their own, so clip searches don't use up the photo quota. Without them, each video
provider uses its photo key:

```ini
PEXELS_VIDEO_API_KEY=...
PIXABAY_VIDEO_API_KEY=...
```

The video providers are `pexels_video` and `pixabay_video`. Choose them and their order with
`STOCK_VIDEO_PROVIDERS`, and set their limits like any other provider's: `STOCK_PEXELS_VIDEO_RATE=200/h`
(Pexels' free key; the default), `STOCK_PIXABAY_VIDEO_CACHE_SECONDS=86400` (Pixabay asks for 24 hours; the
default).

The editor plays a short preview of a clip when the pointer rests on it, straight from the provider's video CDN.
The site's Content-Security-Policy (`frontend/nginx/security-headers.conf`) allows `videos.pexels.com` and
`cdn.pixabay.com` in `media-src` for that.

Both providers' licences allow commercial use and editing without credit, but not selling or redistributing
the clips as they are. Pexels and Pixabay ask apps to credit them, so the Videos tool shows their names.

## Sounds (Freesound)

The Audio tool can have a Freesound tab next to the built-in library: music, sound effects and ambience,
searched through the API and copied into the user's uploads when added. It appears once a key is set.

```ini
FREESOUND_API_KEY=...
```

- Only CC0 sounds are offered by default. `FREESOUND_LICENSES=cc0,by` also allows CC BY: the editor then shows
  the credit lines to publish with a design, and `get_design_credits` gives them over MCP. Licences that
  restrict use (NC, Sampling+, SA, ND) are never offered.
- Previews are relayed by the server, so the browser never talks to Freesound.
- Freesound allows 60 calls a minute and 2,000 a day per key; Doory's default `STOCK_FREESOUND_RATE` is `60/m`.
- Freesound's API terms cover non-commercial use. A commercial service needs an agreement with Freesound first.

The settings are in [configuration.md](../self-hosting/configuration.md#stock-media).

## Adding a provider

New providers get a section on this page and a row in configuration.md. They don't get a page of their own.
