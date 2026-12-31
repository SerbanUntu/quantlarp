# Tech stack

| Area | Choice | Used for |
|---|---|---|
| Framework | Next.js (App Router), React | Static pages, with the game running in the browser |
| Language | TypeScript in strict mode | Everything except the bots |
| Package manager | pnpm | Installing packages and running scripts |
| Formatting and linting | Biome | Style, plus the rule that keeps React out of the simulator |
| Styling | Tailwind CSS, shadcn/ui | Layout, colours and ready-made controls |
| Theme | next-themes | Light, dark and system |
| Charts | Lightweight Charts | Live candles, volume, profit and option curves |
| Bots | Pyodide in a web worker | Running the player's Python in the browser, with NumPy |
| Code editor | CodeMirror | Editing Python |
| Validation | Zod | Checking saved data and the orders returned by bots |
| Storage | Browser local storage | The best stars and the latest bot code for each level |
| Hosting | Vercel | Deployment on a subdomain |
| Unit tests | Vitest | `test/unit/` |
| End-to-end tests | Playwright | `test/e2e/` |
| Commands | just | `just format`, `just check`, `just test` |
