/**
 * The reference tables below the tool are folded: a wide screen opens those marked for it, a jump
 * link (or an address with its anchor) opens the ones in the section it leads to.
 */
export function mountFolds(): void {
  if (matchMedia("(min-width: 768px)").matches)
    for (const fold of document.querySelectorAll<HTMLDetailsElement>("[data-fold=wide]"))
      fold.open = true;

  const openIn = (hash: string) => {
    const section = /^#[a-z][a-z-]*$/.test(hash) ? document.getElementById(hash.slice(1)) : null;
    for (const fold of section?.querySelectorAll<HTMLDetailsElement>("[data-fold]") ?? [])
      fold.open = true;
  };
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-lead] a[href^="#"]'))
    link.addEventListener("click", () => openIn(link.hash));
  window.addEventListener("hashchange", () => openIn(location.hash));
  openIn(location.hash);
}
