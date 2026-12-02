/**
 * The list the header search (components/HeaderSearch.astro) reads: every released
 * tool of one language with its address, name, category and one line. Fetched on the
 * first focus of the search field, so pages carry no copy of it.
 */
import type { APIRoute } from "astro";
import { categories, categoriesRu } from "../../data/categories";

export function getStaticPaths() {
  return [{ params: { lang: "en" } }, { params: { lang: "ru" } }];
}

export const GET: APIRoute = ({ params }) => {
  const ru = params.lang === "ru";
  const list = (ru ? categoriesRu : categories).flatMap((c) =>
    c.tools.map((t) => ({
      u: `${ru ? "/ru" : ""}/${c.slug}/${t.slug}/`,
      n: t.name,
      c: c.label,
      d: t.description,
    })),
  );
  return new Response(JSON.stringify(list), {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
};
