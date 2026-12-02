import type { BarcodeSymbology } from "@belun/tool-engines/utility/barcode-generator";

/** Format names as printed in lists; the same in every language. */
export const BARCODE_NAMES: Record<BarcodeSymbology | "qr", string> = {
  code128: "Code 128",
  gs1128: "GS1-128 (EAN-128)",
  ean13: "EAN-13",
  ean8: "EAN-8",
  upca: "UPC-A",
  upce: "UPC-E",
  isbn: "ISBN",
  itf14: "ITF-14",
  itf: "Interleaved 2 of 5",
  code39: "Code 39",
  code93: "Code 93",
  codabar: "Codabar",
  msi: "MSI",
  pharmacode: "Pharmacode",
  qr: "QR",
};
