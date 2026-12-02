import { describe, expect, it } from "vitest";
import {
  COMPRESS_FORMATS,
  analyzeCompression,
  detectFormat,
  formatBytes,
  getCompressedFilename,
  resolveOutput,
} from "./image-compressor.js";

// The canvas re-encode itself lives in the mount; the engine only decides formats,
// sizes and names.

describe("detectFormat", () => {
  it("recognises JPEG (incl. the non-standard image/jpg), PNG and WebP case-insensitively", () => {
    expect(detectFormat("image/jpeg")?.value).toBe("jpeg");
    expect(detectFormat("image/jpg")?.value).toBe("jpeg");
    expect(detectFormat("IMAGE/PNG")?.value).toBe("png");
    expect(detectFormat("image/webp")?.value).toBe("webp");
  });

  it("returns null for unknown types and empty input", () => {
    expect(detectFormat("image/gif")).toBeNull();
    expect(detectFormat("")).toBeNull();
  });

  it("marks only PNG as lossless", () => {
    expect(COMPRESS_FORMATS.filter((f) => !f.lossy).map((f) => f.value)).toEqual(["png"]);
  });
});

describe("resolveOutput", () => {
  it("forces the chosen lossy format regardless of input", () => {
    expect(resolveOutput("image/png", "jpeg")).toEqual({
      mime: "image/jpeg",
      ext: "jpg",
      lossy: true,
    });
    expect(resolveOutput("image/jpeg", "webp")).toEqual({
      mime: "image/webp",
      ext: "webp",
      lossy: true,
    });
  });

  it("keeps the input format when asked to", () => {
    expect(resolveOutput("image/png", "keep")).toEqual({
      mime: "image/png",
      ext: "png",
      lossy: false,
    });
    expect(resolveOutput("image/jpg", "keep").ext).toBe("jpg");
  });

  it("falls back to JPEG for unknown inputs with keep", () => {
    expect(resolveOutput("image/bmp", "keep")).toEqual({
      mime: "image/jpeg",
      ext: "jpg",
      lossy: true,
    });
  });
});

describe("analyzeCompression", () => {
  it("computes saved bytes and a rounded percentage", () => {
    // 1000 -> 333: saved 667 = 66.7% -> 67
    expect(analyzeCompression(1000, 333)).toEqual({
      originalBytes: 1000,
      compressedBytes: 333,
      savedBytes: 667,
      savedPercent: 67,
      smaller: true,
    });
  });

  it("reports growth as negative savings", () => {
    // 1000 -> 1250: saved -250 = -25%
    const r = analyzeCompression(1000, 1250);
    expect(r.savedBytes).toBe(-250);
    expect(r.savedPercent).toBe(-25);
    expect(r.smaller).toBe(false);
  });

  it("an identical size is not smaller", () => {
    expect(analyzeCompression(500, 500).smaller).toBe(false);
  });

  it("returns the zero result for an empty or negative original", () => {
    expect(analyzeCompression(0, 10)).toEqual({
      originalBytes: 0,
      compressedBytes: 10,
      savedBytes: 0,
      savedPercent: 0,
      smaller: false,
    });
    expect(analyzeCompression(-5, -3)).toMatchObject({ originalBytes: 0, compressedBytes: 0 });
  });
});

describe("formatBytes", () => {
  it("switches units at 1024 and 1024²", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1023)).toBe("1023 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 * 1024)).toBe("1.00 MB");
    expect(formatBytes(5 * 1024 * 1024 + 512 * 1024)).toBe("5.50 MB");
  });

  it("keeps the sign for negative deltas", () => {
    expect(formatBytes(-2048)).toBe("-2.0 KB");
    expect(formatBytes(-10)).toBe("-10 B");
  });
});

describe("getCompressedFilename", () => {
  it("replaces only the last extension", () => {
    expect(getCompressedFilename("photo.png", "jpg")).toBe("photo-compressed.jpg");
    expect(getCompressedFilename("my.holiday.photo.JPEG", "webp")).toBe(
      "my.holiday.photo-compressed.webp",
    );
    expect(getCompressedFilename("фото 1.jpg", "jpg")).toBe("фото 1-compressed.jpg");
  });

  it("falls back to 'image' when there is no base name", () => {
    expect(getCompressedFilename("", "jpg")).toBe("image-compressed.jpg");
    expect(getCompressedFilename(".png", "png")).toBe("image-compressed.png");
    expect(getCompressedFilename("noext", "png")).toBe("noext-compressed.png");
  });
});
