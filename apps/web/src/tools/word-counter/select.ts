/** Selects a part of the text in the field and scrolls to it. */
export function selectInText(textarea: HTMLTextAreaElement, start: number, end: number): void {
  textarea.focus({ preventScroll: true });
  // Placing the caret and focusing again scrolls a long text to the place.
  textarea.setSelectionRange(start, start);
  textarea.blur();
  textarea.focus();
  textarea.setSelectionRange(start, end);
  textarea.scrollIntoView({ block: "center" });
}
