# pyjeebz.com

Personal site for Mujeeb. Built with Astro, React, and TailwindCSS.

## Running Locally

Requires Node.js v22.12.0+.

```bash
npm install
npm run dev
```

## Commands

| Command                    | Action                                                  |
| :------------------------- | :------------------------------------------------------ |
| `npm install`              | Install dependencies                                    |
| `npm run dev`              | Start dev server at `localhost:4321`                    |
| `npm run build`            | Generate OG images and build to `./dist/`               |
| `npm run preview`          | Preview production build locally                        |
| `npm run check`            | Run `astro check` type diagnostics                      |
| `npm run generate:og`      | Regenerate OG images via satori                         |
| `npm run generate:favicon` | Regenerate the favicon and PWA icons from the signature |
| `npm run db:migrate`       | Apply `db/schema.sql` to the guestbook database         |
| `npm run guestbook`        | Moderate guestbook signatures from the terminal         |

## Writing

Writings live in `src/content/writings/` as MDX. A build only includes those
with `status: published`; the dev server shows drafts too. Each one has its
own FM frequency, picked from its slug (`src/lib/stations.ts`) and shown on
the dial under its title.
