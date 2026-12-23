# LaunchXd site

The landing page, in Next.js. Every page is static.

```sh
npm install
npm run dev      # http://localhost:4300
npm run check    # types
npm run build
```

- **The editor pictures are the editor.** `npm run sync-editor` copies its page from `../editor/src` into `src/live` and `src/components`. Do not edit those copies. A script in `src/demo` plays the part of its server, and `src/app/stage` plays the made-up film. Run it after the editor changes, then `npm run check`.
- **Facts and links** are in `src/lib/content.ts`, taken from `docs/index.html` and `cli/README.md`.
- **Colours and type** are in `src/app/globals.css`.
- **Videos** stay on the GitHub release `site-media`. None are in git.

On Vercel, set the root directory to `site`. Set `NEXT_PUBLIC_SITE_URL` once there is a domain.
