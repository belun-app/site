import { describe, expect, it } from "vitest";
import { getResizeFilename, heightFromWidth, widthFromHeight } from "./image-resizer.js";

// Canvas drawing is in the mount; the engine keeps the aspect ratio and names files.

describe("heightFromWidth / widthFromHeight", () => {
  it("keeps the aspect ratio with rounding", () => {
    // 1920x1080 at width 1280 -> 1280/1920*1080 = 720
    expect(heightFromWidth(1280, 1920, 1080)).toBe(720);
    // 1000x333 at width 500 -> 166.5 -> 167
    expect(heightFromWidth(500, 1000, 333)).toBe(167);
    // 1920x1080 at height 480 -> 853.33 -> 853
    expect(widthFromHeight(480, 1920, 1080)).toBe(853);
  });

  it("never rounds down to 0 for tiny targets", () => {
    // 4000x10 at width 1 -> 0.0025 -> clamped to 1
    expect(heightFromWidth(1, 4000, 10)).toBe(1);
    expect(widthFromHeight(1, 10, 4000)).toBe(1);
  });

  it("returns 0 when any dimension is missing", () => {
    expect(heightFromWidth(0, 100, 100)).toBe(0);
    expect(heightFromWidth(100, 0, 100)).toBe(0);
    expect(widthFromHeight(100, 100, 0)).toBe(0);
    expect(heightFromWidth(Number.NaN, 100, 100)).toBe(0);
  });
});

describe("getResizeFilename", () => {
  it("inserts the size before the lower-cased extension", () => {
    expect(getResizeFilename("photo.JPG", 800, 600)).toBe("photo-800x600.jpg");
    expect(getResizeFilename("a.b.png", 10, 20)).toBe("a.b-10x20.png");
  });

  it("defaults the extension to .jpg when the name has none", () => {
    expect(getResizeFilename("photo", 1, 2)).toBe("photo-1x2.jpg");
  });

  it("uses the output format's extension", () => {
    expect(getResizeFilename("photo.jpg", 800, 600, "png")).toBe("photo-800x600.png");
    expect(getResizeFilename("photo.PNG", 800, 600, "webp")).toBe("photo-800x600.webp");
    expect(getResizeFilename("photo", 1, 2, "jpeg")).toBe("photo-1x2.jpg");
  });
});
