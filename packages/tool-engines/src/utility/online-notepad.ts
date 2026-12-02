/**
 * Word, character and line counts of a note, and a file name taken from its first line.
 */

export interface NoteStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  lines: number;
}

/**
 * Count words, characters, and lines of a note.
 * Empty input returns all-zero counts — never throws.
 */
export function noteStats(text: string): NoteStats {
  const characters = text.length;
  const charactersNoSpaces = text.replace(/\s/g, "").length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const lines = text === "" ? 0 : text.split(/\r\n|\r|\n/).length;
  return { words, characters, charactersNoSpaces, lines };
}

/**
 * Build a safe filename for the downloaded note.
 * Falls back to a default when the note is empty or has no usable first line.
 */
export function noteFilename(text: string): string {
  const firstLine = text.split(/\r\n|\r|\n/, 1)[0]?.trim() ?? "";
  const base = firstLine
    .toLowerCase()
    .replace(/[^a-z0-9Ѐ-ӿ\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50);
  return `${base || "note"}.txt`;
}
