# Private report deployment

`/taw/` serves the supplied TAW report through `api/taw.js`, using the encrypted Vercel `SEVEN_REVIEW_PASSWORD` environment variable. All report files require the signed session; they must never be moved into `public/`.

This repository is public. The report payload is deliberately ignored by Git at `private-content/taw/`. The private original runtime is retained on Ciru at `/home/crown/taw-report-content-20260920` and in the Seven project private hosting evidence. Restore it before building a fresh checkout. The prebuild guard prevents an incomplete Git deployment replacing the working report. Deploy from the complete Ciru working directory using the existing direct Vercel production procedure. `.vercelignore` includes the private payload for function bundling while excluding local environment files.

September 20 production: `ciru-ai-site-7obbtv9s6-ciru-ais-projects.vercel.app`. Public entry: https://ciru.ai/taw/. Content is supplied research, not newly verified operational policy. Password values are never stored in this repository.

## Seven work-list review

`/seven/` serves JC's Seven to-do review for David through `api/seven-review.js`, behind the same `SEVEN_REVIEW_PASSWORD` with a signed eight-hour session. The page payload is ignored by Git at `private-content/seven-review/index.html`; its source is `~/Documents/ChatGPT/seven/private/comprehensive-status-20261023/` on Arche. Marks and notes are stored in the private Vercel Blob store `seven-review` (`seven-review-20261023/state.json`), read and written only by the authenticated function.

## New Lab screening room

The server function for `/newlab/minimax` reads the index, poster and original MP4 from the Git-ignored `private-content/newlab-minimax/` directory on Ciru. Its production credentials are `NEWLAB_MINIMAX_PASSWORD` and `NEWLAB_MINIMAX_SESSION_SECRET`. Keep the entire directory with the other private payloads for direct deployments. The original film is `production/edit/v1/review.mp4` in the `m78` project on Arche.
