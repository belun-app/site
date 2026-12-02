/// <reference lib="webworker" />
/**
 * Web Worker for the spell checker: dictionary building and checking run here, off the
 * page's main thread, so typing stays responsive. Protocol: see `service.ts`.
 */
import { type ServiceRequest, SpellService } from "./service";

const scope = self as unknown as DedicatedWorkerGlobalScope;

// Off the main thread a first pass can afford more time, and one long unknown word may
// take a while without blocking anything; the cap only keeps results coming.
const service = new SpellService((reply) => scope.postMessage(reply), {
  first: 250,
  next: 100,
  perWord: 400,
});

scope.addEventListener("message", (event: MessageEvent<ServiceRequest>) => {
  service.handle(event.data);
});
