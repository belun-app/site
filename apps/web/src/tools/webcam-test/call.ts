/**
 * "How a call shows you": the live camera is encoded by the browser's own call engine (WebRTC)
 * at the bit rate of a chosen profile and decoded next to the preview. Both ends of the
 * connection live in this page and there is no ICE server, so nothing leaves the device.
 */
import {
  CALL_PROFILES,
  type CallProfile,
  callScale,
  withCallBitrate,
} from "@belun/tool-engines/system/webcam-test";

export interface CallReading {
  width: number;
  height: number;
  fps: number;
  /** Frames per second the camera hands to the encoder; 0 when the browser does not say */
  cameraFps: number;
  kbps: number;
  /** The encoder lowers the quality because the processor cannot keep up */
  cpuLimited: boolean;
}

export interface CallHandlers {
  /** Once a second while the preview runs */
  onReading(reading: CallReading): void;
  onFail(): void;
}

type OutboundStats = RTCOutboundRtpStreamStats & {
  framesPerSecond?: number;
  frameWidth?: number;
  frameHeight?: number;
  qualityLimitationReason?: string;
};

/** How long the local connection may take before the preview gives up. */
const CONNECT_MS = 8000;

export function callProfile(id: string): CallProfile | null {
  return CALL_PROFILES.find((p) => p.id === id) ?? null;
}

export function callSupported(): boolean {
  return typeof RTCPeerConnection !== "undefined";
}

/** Start the preview; the returned function stops it and frees both connections. */
export function startCallPreview(
  track: MediaStreamTrack,
  target: HTMLVideoElement,
  profile: CallProfile,
  handlers: CallHandlers,
): () => void {
  const sender = new RTCPeerConnection();
  const receiver = new RTCPeerConnection();
  let stopped = false;
  let statsTimer = 0;
  let connectTimer = 0;
  let last = { bytes: 0, at: 0 };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(statsTimer);
    window.clearTimeout(connectTimer);
    sender.close();
    receiver.close();
    target.srcObject = null;
  };
  const fail = (): void => {
    if (stopped) return;
    stop();
    handlers.onFail();
  };

  // Candidates may arrive before the other side has its description: hold them until then.
  const trickle = (from: RTCPeerConnection, to: RTCPeerConnection): (() => void) => {
    const held: RTCIceCandidate[] = [];
    let ready = false;
    const add = (c: RTCIceCandidate) => void to.addIceCandidate(c).catch(() => undefined);
    from.onicecandidate = (e) => {
      if (!e.candidate || stopped) return;
      if (ready) add(e.candidate);
      else held.push(e.candidate);
    };
    return () => {
      ready = true;
      for (const c of held.splice(0)) add(c);
    };
  };

  async function read(): Promise<void> {
    const stats = await sender.getStats().catch(() => null);
    if (stopped || !stats) return;
    const entries = [...(stats as unknown as Map<string, OutboundStats>).values()];
    const source = entries.find((e) => (e.type as string) === "media-source" && e.kind === "video");
    for (const entry of entries) {
      if (entry.type !== "outbound-rtp" || entry.kind !== "video") continue;
      const bytes = entry.bytesSent ?? 0;
      const kbps = last.at ? ((bytes - last.bytes) * 8) / (entry.timestamp - last.at) : 0;
      last = { bytes, at: entry.timestamp };
      if (!entry.frameWidth || !entry.frameHeight || kbps <= 0) continue;
      handlers.onReading({
        width: entry.frameWidth,
        height: entry.frameHeight,
        fps: entry.framesPerSecond ?? 0,
        cameraFps: source?.framesPerSecond ?? 0,
        kbps,
        cpuLimited: entry.qualityLimitationReason === "cpu",
      });
    }
  }

  async function connect(): Promise<void> {
    const toReceiver = trickle(sender, receiver);
    const toSender = trickle(receiver, sender);
    receiver.ontrack = (e) => {
      if (stopped) return;
      target.srcObject = new MediaStream([e.track]);
      void target.play().catch(() => undefined);
    };
    receiver.onconnectionstatechange = () => {
      if (receiver.connectionState === "connected") window.clearTimeout(connectTimer);
      if (receiver.connectionState === "failed") fail();
    };
    const { width = 0, height = 0 } = track.getSettings();
    const limits: RTCRtpEncodingParameters = {
      maxBitrate: profile.kbps * 1000,
      scaleResolutionDownBy: callScale(width, height, profile.lines),
    };
    sender.addTransceiver(track, { direction: "sendonly", sendEncodings: [limits] });
    await sender.setLocalDescription(await sender.createOffer());
    if (stopped || !sender.localDescription) return;
    await receiver.setRemoteDescription(sender.localDescription);
    toReceiver();
    await receiver.setLocalDescription(await receiver.createAnswer());
    if (stopped || !receiver.localDescription) return;
    await sender.setRemoteDescription({
      type: "answer",
      sdp: withCallBitrate(receiver.localDescription.sdp, profile.kbps),
    });
    toSender();
    statsTimer = window.setInterval(() => void read(), 1000);
  }

  connectTimer = window.setTimeout(fail, CONNECT_MS);
  connect().catch(fail);
  return stop;
}
