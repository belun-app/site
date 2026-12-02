import { describe, expect, it } from "vitest";
import {
  FORMAT_OPTIONS,
  type OutputFormat,
  classifyInput,
  formatOption,
  getOutputFilename,
  isEncodedAs,
  uniqueNames,
} from "./image-converter.js";

// Decoding and canvas re-encoding happen in the mount; naming, input checks, the
// encoder-fallback check and the matte decision are engine logic.

describe("FORMAT_OPTIONS", () => {
  it("lists the four output formats with quality only for lossy ones", () => {
    expect(FORMAT_OPTIONS.map((f) => f.value)).toEqual(["jpeg", "png", "webp", "avif"]);
    expect(FORMAT_OPTIONS.filter((f) => !f.supportsQuality).map((f) => f.value)).toEqual(["png"]);
  });

  it("only JPEG lacks an alpha channel, so only JPEG gets a white matte", () => {
    expect(FORMAT_OPTIONS.filter((f) => !f.alpha).map((f) => f.value)).toEqual(["jpeg"]);
  });

  it("only JPEG and PNG are offered without probing the browser's encoder", () => {
    expect(FORMAT_OPTIONS.filter((f) => f.universal).map((f) => f.value)).toEqual(["jpeg", "png"]);
  });
});

describe("isEncodedAs", () => {
  it("accepts a blob of the requested type", () => {
    expect(isEncodedAs("avif", "image/avif")).toBe(true);
    expect(isEncodedAs("jpeg", "image/jpeg")).toBe(true);
    expect(isEncodedAs("webp", "IMAGE/WEBP")).toBe(true);
  });

  it("rejects the PNG a canvas returns when it cannot encode the format", () => {
    // Chrome, Edge and WebKit answer toBlob(…, "image/avif") with image/png.
    expect(isEncodedAs("avif", "image/png")).toBe(false);
    expect(isEncodedAs("webp", "image/png")).toBe(false);
    expect(isEncodedAs("jpeg", "")).toBe(false);
    expect(isEncodedAs("png", null)).toBe(false);
  });
});

describe("formatOption", () => {
  it("falls back to JPEG for an unknown value", () => {
    expect(formatOption("tiff").value).toBe("jpeg");
    expect(formatOption("webp").mime).toBe("image/webp");
  });
});

describe("getOutputFilename", () => {
  it("swaps the extension for the target format", () => {
    expect(getOutputFilename("photo.png", "jpeg")).toBe("photo.jpg");
    expect(getOutputFilename("photo.jpg", "webp")).toBe("photo.webp");
    expect(getOutputFilename("photo.gif", "avif")).toBe("photo.avif");
    expect(getOutputFilename("scan.JPG", "png")).toBe("scan.png");
  });

  it("replaces only the last extension and keeps Unicode names", () => {
    expect(getOutputFilename("a.b.c.gif", "png")).toBe("a.b.c.png");
    expect(getOutputFilename("снимок.bmp", "jpeg")).toBe("снимок.jpg");
  });

  it("adds an extension to a name without one", () => {
    expect(getOutputFilename("photo", "png")).toBe("photo.png");
  });

  it("falls back to JPEG for an unknown format value", () => {
    expect(getOutputFilename("x.png", "tiff" as OutputFormat)).toBe("x.jpg");
  });

  it("falls back to a base name when the original has none", () => {
    expect(getOutputFilename(".png", "jpeg")).toBe("image.jpg");
  });
});

describe("uniqueNames", () => {
  it("keeps distinct names as they are", () => {
    expect(uniqueNames(["a.jpg", "b.jpg"])).toEqual(["a.jpg", "b.jpg"]);
  });

  it("numbers repeats so a ZIP does not overwrite files (photo.png + photo.webp → JPEG)", () => {
    expect(uniqueNames(["photo.jpg", "photo.jpg", "Photo.jpg"])).toEqual([
      "photo.jpg",
      "photo (2).jpg",
      "Photo (3).jpg",
    ]);
  });

  it("skips a number already taken by another file", () => {
    expect(uniqueNames(["x.png", "x (2).png", "x.png"])).toEqual([
      "x.png",
      "x (2).png",
      "x (3).png",
    ]);
  });
});

describe("classifyInput", () => {
  it("accepts any image/* type the browser reports", () => {
    expect(classifyInput("photo.jpg", "image/jpeg")).toBe("image");
    expect(classifyInput("anim.gif", "image/gif")).toBe("image");
    expect(classifyInput("pic.avif", "image/avif")).toBe("image");
  });

  it("falls back to the extension when Windows reports no type", () => {
    expect(classifyInput("pic.avif", "")).toBe("image");
    expect(classifyInput("PIC.WEBP", "")).toBe("image");
  });

  it("sends HEIC to the HEIC tool by name or by type", () => {
    expect(classifyInput("IMG_0001.HEIC", "")).toBe("heic");
    expect(classifyInput("IMG_0001.heic", "image/heic")).toBe("heic");
    expect(classifyInput("x", "image/heif")).toBe("heic");
  });

  it("rejects non-images", () => {
    expect(classifyInput("notes.txt", "text/plain")).toBe("not-image");
    expect(classifyInput("archive", "")).toBe("not-image");
  });
});
