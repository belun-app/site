import { describe, expect, it } from "vitest";
import {
  ASPECT_PRESETS,
  CROP_FORMATS,
  clampCropRect,
  getCropFilename,
  getDefaultCrop,
  scaleCropRect,
} from "./image-cropper.js";

// Drawing the crop overlay and exporting the canvas are DOM-bound (mount); the
// rectangle maths below is what decides the output pixels.

describe("clampCropRect", () => {
  it("keeps an in-bounds rectangle unchanged", () => {
    expect(clampCropRect({ x: 10, y: 20, width: 30, height: 40 }, 100, 100)).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
  });

  it("shrinks oversize rectangles to the image and pushes them inside", () => {
    expect(clampCropRect({ x: 50, y: 50, width: 500, height: 80 }, 200, 100)).toEqual({
      x: 0,
      y: 20, // 100 - 80
      width: 200,
      height: 80,
    });
  });

  it("clamps negative positions to 0 and enforces a 1px minimum", () => {
    expect(clampCropRect({ x: -5, y: -5, width: 0, height: -10 }, 50, 50)).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });

  it("returns an empty rect for an empty image", () => {
    expect(clampCropRect({ x: 1, y: 1, width: 1, height: 1 }, 0, 10)).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });
});

describe("getDefaultCrop", () => {
  it("free crop is a centred 80% box", () => {
    // 1000x500 -> 800x400 at ((1000-800)/2, (500-400)/2)
    expect(getDefaultCrop(1000, 500, null)).toEqual({ x: 100, y: 50, width: 800, height: 400 });
  });

  it("fits the largest box of the ratio, limited by height", () => {
    // 1000x500, 1:1 -> 500x500 centred at x=250
    expect(getDefaultCrop(1000, 500, 1)).toEqual({ x: 250, y: 0, width: 500, height: 500 });
  });

  it("fits the largest box of the ratio, limited by width", () => {
    // 400x1000, 16:9 -> width 400, height round(400*9/16)=225, y=(1000-225)/2=387.5 -> 388
    expect(getDefaultCrop(400, 1000, 16 / 9)).toEqual({ x: 0, y: 388, width: 400, height: 225 });
  });

  it("every preset produces a box inside the image with the right ratio", () => {
    for (const p of ASPECT_PRESETS) {
      const r = getDefaultCrop(1920, 1080, p.ratio);
      expect(r.x + r.width).toBeLessThanOrEqual(1920);
      expect(r.y + r.height).toBeLessThanOrEqual(1080);
      if (p.ratio) expect(Math.abs(r.width / r.height - p.ratio)).toBeLessThan(0.01);
    }
  });

  it("returns an empty rect for zero or negative image sizes", () => {
    expect(getDefaultCrop(0, 0, null)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(getDefaultCrop(-1, 10, 1)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
  });
});

describe("scaleCropRect", () => {
  it("scales display pixels to natural pixels with rounding", () => {
    // display shown at half size: scale 2
    expect(scaleCropRect({ x: 10.4, y: 5, width: 100, height: 50.3 }, 2, 2)).toEqual({
      x: 21,
      y: 10,
      width: 200,
      height: 101,
    });
  });

  it("never scales a side below 1px", () => {
    expect(scaleCropRect({ x: 0, y: 0, width: 0.1, height: 0.1 }, 1, 1)).toEqual({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
  });
});

describe("getCropFilename", () => {
  it("drops the extension and appends the size", () => {
    expect(getCropFilename("photo.jpg", 640, 480)).toBe("photo-crop-640x480");
    expect(getCropFilename("", 1, 1)).toBe("image-crop-1x1");
  });

  it("offers JPEG, PNG and WebP", () => {
    expect(CROP_FORMATS.map((f) => f.ext)).toEqual(["jpg", "png", "webp"]);
  });
});
