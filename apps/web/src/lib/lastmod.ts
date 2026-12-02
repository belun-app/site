import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";

/**
 * Real last-modified dates for every page, for the sitemap `<lastmod>` and the
 * `dateModified` field of page JSON-LD.
 *
 * - Blog posts: frontmatter `updatedDate`, else `pubDate`.
 * - Everything else: the newest git commit that touched the page's own sources —
 *   the page `.astro` file, the tool's `apps/web/src/tools/<slug>/` folder, the
 *   engine in `packages/tool-engines`, and any `lib/` / `data/` module the page
 *   imports. Shared chrome (layouts, components, CSS) deliberately does not
 *   count: a footer tweak is not a content change of 690 pages.
 *
 * The git history is read once per process with a single `git log`. Without git
 * (or outside a repo) every lookup returns `undefined` and the sitemap simply
 * carries no `<lastmod>` — the build never fails on it.
 */

const SRC_ROOTS = ["apps/web/src", "packages/tool-engines/src"];
const WEB = "apps/web";

let repoRoot: string | null | undefined;
let fileDates: Map<string, string> | undefined;
let blogDates: Map<string, Date> | undefined;
const pageCache = new Map<string, string | undefined>();

function findRepoRoot(): string | null {
  if (repoRoot !== undefined) return repoRoot;
  try {
    repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: process.cwd(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    // No git: still locate the repo so blog dates (frontmatter) keep working.
    let dir = process.cwd();
    repoRoot = null;
    for (let i = 0; i < 5; i++) {
      if (existsSync(join(dir, WEB, "src"))) {
        repoRoot = dir;
        break;
      }
      dir = dirname(dir);
    }
  }
  return repoRoot;
}

/** repo-relative posix path → ISO date of the newest commit touching it. */
function gitFileDates(): Map<string, string> {
  if (fileDates) return fileDates;
  fileDates = new Map();
  const root = findRepoRoot();
  if (!root) return fileDates;
  let out = "";
  try {
    out = execFileSync(
      "git",
      ["log", "--no-renames", "--format=%x00%cI", "--name-only", "--", ...SRC_ROOTS],
      {
        cwd: root,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
  } catch {
    return fileDates;
  }
  // Newest commit first, so the first date seen for a path is its latest.
  for (const chunk of out.split("\0")) {
    const lines = chunk.split("\n");
    const date = lines.shift()?.trim();
    if (!date) continue;
    for (const line of lines) {
      const file = line.trim();
      if (file && !fileDates.has(file)) fileDates.set(file, date);
    }
  }
  return fileDates;
}

/** Newest date among the files at `path` (a file, or a path prefix without extension). */
function newestUnder(path: string): string | undefined {
  const dates = gitFileDates();
  let best: string | undefined;
  for (const [file, date] of dates) {
    const stem = file.replace(/\.[^/.]+$/, "");
    if (file === path || stem === path || file.startsWith(`${path}/`)) {
      if (!best || date > best) best = date;
    }
  }
  return best;
}

const COUNTS = [/^apps\/web\/src\/(tools|lib|data)\//, /^packages\/tool-engines\/src\//];

/** Import specifiers of a source file, resolved to repo-relative posix paths (no extension). */
function importsOf(repoPath: string): string[] {
  const root = findRepoRoot();
  if (!root) return [];
  let text: string;
  try {
    text = readFileSync(join(root, repoPath), "utf8");
  } catch {
    return [];
  }
  const found: string[] = [];
  for (const [, spec] of text.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)) {
    let target: string | null = null;
    if (spec.startsWith("@belun/tool-engines/")) {
      target = `packages/tool-engines/src/${spec.slice("@belun/tool-engines/".length)}`;
    } else if (spec.startsWith(".")) {
      target = posix.normalize(posix.join(posix.dirname(repoPath), spec));
    }
    if (!target) continue;
    target = target.replace(/\.(ts|js|mjs|astro)$/, "");
    // A tool's mount script stands for its whole folder.
    const toolDir = /^(apps\/web\/src\/tools\/[^/]+)\//.exec(target)?.[1];
    found.push(toolDir ?? target);
  }
  return found;
}

/** Repo-relative `.astro` file that renders a site path, if it is a static page. */
function pageFile(pathname: string): string | null {
  const root = findRepoRoot();
  if (!root) return null;
  const clean = pathname.replace(/^\/+|\/+$/g, "");
  // src/staged-pages: optional folder of unpublished pages, built only with BELUN_INCLUDE_STAGED=1.
  const candidates = clean
    ? [
        `${WEB}/src/pages/${clean}.astro`,
        `${WEB}/src/pages/${clean}/index.astro`,
        `${WEB}/src/staged-pages/${clean}.astro`,
      ]
    : [`${WEB}/src/pages/index.astro`];
  return candidates.find((c) => existsSync(join(root, c))) ?? null;
}

function readBlogDates(): Map<string, Date> {
  if (blogDates) return blogDates;
  blogDates = new Map();
  const root = findRepoRoot();
  if (!root) return blogDates;
  for (const lang of ["en", "ru"]) {
    const dir = join(root, WEB, "src/content/blog", lang);
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;
      const fm =
        /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, file), "utf8"))?.[1] ?? "";
      const pick = (key: string) =>
        new RegExp(`^${key}:\\s*["']?([0-9][^"'\\r\\n]*)`, "m").exec(fm)?.[1];
      const raw = pick("updatedDate") ?? pick("pubDate");
      const date = raw ? new Date(raw) : null;
      if (date && !Number.isNaN(date.valueOf())) {
        blogDates.set(`${lang === "en" ? "" : `/${lang}`}/blog/${file.slice(0, -3)}/`, date);
      }
    }
  }
  return blogDates;
}

function maxIso(dates: (string | undefined)[]): string | undefined {
  let best: string | undefined;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const d of dates) {
    if (!d) continue;
    const ms = Date.parse(d);
    if (!Number.isNaN(ms) && ms > bestMs) {
      bestMs = ms;
      best = new Date(ms).toISOString();
    }
  }
  return best;
}

/**
 * Last-modified date (ISO 8601) of a site path such as `/ru/utility/stopwatch-timer/`
 * or an absolute URL on the site. `undefined` when it cannot be determined.
 */
export function pageLastmod(pathOrUrl: string): string | undefined {
  const pathname = pathOrUrl.replace(/^https?:\/\/[^/]+/, "").replace(/[?#].*$/, "");
  const key = pathname.endsWith("/") ? pathname : `${pathname}/`;
  if (pageCache.has(key)) return pageCache.get(key);

  let result: string | undefined;
  const blog = readBlogDates();
  const post = blog.get(key);
  if (post) {
    result = post.toISOString();
  } else if (/^\/(ru\/)?blog\/$/.test(key)) {
    // Blog index: newest post of that language, or the index page itself.
    const prefix = key;
    const newest = [...blog].filter(([k]) => k.startsWith(prefix)).map(([, d]) => d.toISOString());
    result = maxIso([...newest, newestUnder(pageFile(key) ?? "")]);
  } else {
    const file = pageFile(key);
    if (file) {
      const sources = new Set<string>([file]);
      for (const dep of importsOf(file)) {
        if (!COUNTS.some((re) => re.test(dep))) continue;
        sources.add(dep);
        // One more hop: a tool's mount script → its engine.
        if (dep.startsWith(`${WEB}/src/tools/`)) {
          const root = findRepoRoot();
          const dir = root ? join(root, dep) : "";
          if (dir && existsSync(dir)) {
            for (const f of readdirSync(dir)) {
              for (const sub of importsOf(`${dep}/${f}`)) {
                if (COUNTS.some((re) => re.test(sub))) sources.add(sub);
              }
            }
          }
        }
      }
      result = maxIso([...sources].map((s) => newestUnder(s)));
      // A page that exists but has no commit yet is being written right now: its last
      // modification is today.
      // (Only with git history available; without git there are no dates at all.)
      if (!result && gitFileDates().size > 0) result = new Date().toISOString();
    }
  }
  pageCache.set(key, result);
  return result;
}

/** For tests/diagnostics: the repo root this module resolved, relative to cwd. */
export function lastmodRepoRoot(): string | null {
  const root = findRepoRoot();
  return root ? relative(process.cwd(), resolve(root)) || "." : null;
}
