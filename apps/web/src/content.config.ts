import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// Astro 6+ removed legacy collections (type: "content"); the glob loader replaces them.
// An entry id is its path without the extension: "en/typing-speed-test-guide".
const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    relatedTool: z.string().optional(),
    relatedToolCategory: z.string().optional(),
    relatedToolName: z.string().optional(),
    image: z.string().optional(),
    imageWebp: z.string().optional(),
    imageAlt: z.string().optional(),
    imageWidth: z.number().optional(),
    imageHeight: z.number().optional(),
    /** Optional FAQ; the layout emits it as FAQPage JSON-LD */
    faq: z
      .array(
        z.object({
          question: z.string(),
          answer: z.string(),
        }),
      )
      .optional(),
  }),
});

export const collections = { blog };
