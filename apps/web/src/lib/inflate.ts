/**
 * Flate in the browser (Compression Streams API), shared by every tool that reads or writes PDF
 * streams.
 */

type Transform = CompressionStream | DecompressionStream;

/** Runs the bytes through a compression stream; rejects when the stream reports bad data. */
async function through(stream: Transform, data: Uint8Array): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  // Bad data fails on both ends: the reader reports it, the writer's copy is dropped.
  writer.write(data as Uint8Array<ArrayBuffer>).catch(() => undefined);
  writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Old browsers have neither; every Flate stream is unreadable there. */
export const canInflate = typeof DecompressionStream === "function";
export const canDeflate = typeof CompressionStream === "function";

const isBlank = (byte: number) =>
  byte === 0x0a || byte === 0x0d || byte === 0x20 || byte === 0x09 || byte === 0;

/**
 * Where the compressed data may end: at the last byte, or, when the stream ends in line ends,
 * spaces or zeros, anywhere in the first four of them, since the checksum may end in such bytes.
 */
function possibleEnds(data: Uint8Array): number[] {
  let core = data.length;
  while (core > 0 && isBlank(data[core - 1])) core--;
  const ends = [data.length];
  for (let end = core; end < data.length && end <= core + 4; end++) ends.push(end);
  return ends;
}

async function inflateAs(
  format: "deflate" | "deflate-raw",
  data: Uint8Array,
): Promise<Uint8Array | null> {
  for (const end of possibleEnds(data)) {
    try {
      return await through(new DecompressionStream(format), data.subarray(0, end));
    } catch {
      /* try the next end */
    }
  }
  return null;
}

/**
 * A zlib stream whose checksum is wrong, cut short by a tool that took its last byte for a line
 * end, or followed by a few bytes of junk. The data before it is complete: without the two bytes
 * of the header it is raw DEFLATE, which says itself where it ends.
 */
async function inflateUnchecked(data: Uint8Array): Promise<Uint8Array | null> {
  const zlib = (data[0] & 0x0f) === 8 && ((data[0] << 8) | data[1]) % 31 === 0;
  if (!zlib) return null;
  for (let tail = 0; tail <= 8; tail++) {
    const body = data.subarray(2, Math.max(2, data.length - tail));
    try {
      return await through(new DecompressionStream("deflate-raw"), body);
    } catch {
      /* try a longer tail */
    }
  }
  return null;
}

/**
 * Inflates a PDF stream. Most are zlib-wrapped; a few writers emit raw DEFLATE, and a few count
 * the line end after the data in /Length. DecompressionStream takes those extra bytes for junk
 * and rejects the whole stream, where other PDF readers ignore them.
 */
export async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const out =
    (await inflateAs("deflate", data)) ??
    (await inflateAs("deflate-raw", data)) ??
    (await inflateUnchecked(data));
  if (!out) throw new TypeError("not a Flate stream");
  return out;
}

/** zlib-wrapped DEFLATE, as /FlateDecode wants it. */
export const deflate = (data: Uint8Array) => through(new CompressionStream("deflate"), data);

/** Bare DEFLATE, as ZIP archives hold it. */
export const deflateRaw = (data: Uint8Array) => through(new CompressionStream("deflate-raw"), data);
