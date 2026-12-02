/**
 * Classes for a wide table that stacks below `md` instead of scrolling sideways: a row becomes
 * a block, and every cell with `data-label` starts with the name of its column. The elements
 * need explicit ARIA roles, because `display: block` takes the table semantics away.
 */
export const STACKED = {
  table: "w-full text-sm border-collapse max-md:block",
  /** Hidden when stacked: the labels say the same. */
  head: "max-md:hidden",
  body: "max-md:block",
  row: "max-md:block max-md:py-3",
  cell: "max-md:block max-md:px-0 max-md:py-0.5",
  /** "Column: value" on one line. */
  inline: "max-md:before:content-[attr(data-label)_':_'] max-md:before:font-medium",
  /** The column's name above the value, for short values in a grid. */
  above:
    "max-md:before:block max-md:before:content-[attr(data-label)] max-md:before:text-xs max-md:before:text-zinc-600 dark:max-md:before:text-zinc-400",
};
