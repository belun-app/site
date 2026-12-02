# Contributing

Thanks for taking the time to help. The site is maintained by one person, so bug reports and
small, discussed fixes are the most useful contributions.

## Reporting a bug

Open an issue with the page address, what you did (the input, or a small file that shows the
problem if you can share it), what you got and what you expected, and your browser and
device. Wrong results, broken layouts on a phone, and places where a page says something that
is not true are all bugs.

Security and privacy problems: please do not open a public issue; see
[SECURITY.md](SECURITY.md).

## Pull requests

Pull requests by prior discussion only:

1. Open an issue first and wait for a reply, so we can agree on the change before you spend
   time on it. Unannounced pull requests, new tools and large refactors are likely to be
   closed.
2. Add or update tests: engine tests next to the engine
   (`packages/tool-engines/src/**/*.test.ts`, Vitest), site tests in `scripts/tests`
   (`node --test`).
3. Run the checks locally (Node 22.13 or later, pnpm 9):

   ```sh
   pnpm install
   pnpm lint
   pnpm test
   pnpm check:processing
   pnpm build
   ```

Ground rules:

- A tool works on the device unless it cannot. A change that makes a tool use the network
  updates its sentence in `apps/web/src/data/tool-processing.ts` and its entry in
  `apps/web/src/data/off-device.ts` in the same pull request; `pnpm check:processing` fails
  otherwise.
- Every page exists in English and in Russian. A change to the text of one changes the other.
- Analytics IDs live only in `apps/web/src/data/site-config.ts`. If you deploy your own copy
  to test a change, set them to `null` (or your own) first, so that your visits do not land in
  belun.app's analytics.
- No new runtime dependencies without a strong reason.
- Code and comments are in English.

By contributing you agree that your code is licensed under the MIT licence and your text and
images under CC BY 4.0, like the rest of the repository.

## How changes reach this repository

The site is developed in a private source tree and exported here. An accepted pull request is
applied there and comes back with the next export; you are credited in the commit.

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md).
