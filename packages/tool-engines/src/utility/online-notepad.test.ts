import { describe, expect, it } from "vitest";
import { noteFilename, noteStats } from "./online-notepad.js";

describe("noteStats", () => {
  it("returns zeroes for an empty note", () => {
    expect(noteStats("")).toEqual({ words: 0, characters: 0, charactersNoSpaces: 0, lines: 0 });
  });

  it("counts words, characters and lines (hand-counted)", () => {
    // "Hello world\nsecond line" = 11 + 1 + 11 = 23 chars, 3 whitespace
    expect(noteStats("Hello world\nsecond line")).toEqual({
      words: 4,
      characters: 23,
      charactersNoSpaces: 20,
      lines: 2,
    });
  });

  it("counts blank lines as lines but not as words", () => {
    expect(noteStats("a\n\n\nb")).toMatchObject({ words: 2, lines: 4 });
    expect(noteStats("   ")).toMatchObject({
      words: 0,
      characters: 3,
      charactersNoSpaces: 0,
      lines: 1,
    });
    expect(noteStats("x\r\ny\rz")).toMatchObject({ lines: 3 });
    // a trailing newline starts a new (empty) line, as in any editor
    expect(noteStats("x\n").lines).toBe(2);
  });

  it("handles Cyrillic", () => {
    expect(noteStats("Привет мир")).toMatchObject({ words: 2, characters: 10 });
  });
});

describe("noteFilename", () => {
  it("slugs the first line", () => {
    expect(noteFilename("Shopping List!\nmilk")).toBe("shopping-list.txt");
    expect(noteFilename("  Meeting  notes -- 2024/05/01  ")).toBe("meeting-notes-20240501.txt");
  });

  it("keeps Cyrillic letters", () => {
    expect(noteFilename("Список покупок")).toBe("список-покупок.txt");
  });

  it("truncates to 50 characters", () => {
    const name = noteFilename("a".repeat(80));
    expect(name).toBe(`${"a".repeat(50)}.txt`);
  });

  it("falls back to note.txt when nothing usable is left", () => {
    expect(noteFilename("")).toBe("note.txt");
    expect(noteFilename("\nsecond line only")).toBe("note.txt");
    expect(noteFilename("!!! 👍 ???")).toBe("note.txt");
  });

  it("never produces path separators or reserved characters", () => {
    const name = noteFilename('..\\..//etc:passwd*?"<>|');
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
    expect(name).toBe("etcpasswd.txt");
  });
});
