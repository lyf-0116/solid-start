import type { H3Event } from "h3";
import type { FetchEvent } from "./types.ts";

/**
 * What the response has done so far. A redirect has to become real response
 * headers until the shell is flushed, and has to become a client-side script
 * after that; early hints can only be sent before the response headers are.
 */
export interface ResponseState {
  headersSent: boolean;
  shellFlushed: boolean;
  earlyHintsSent: boolean;
  redirectSent: boolean;
  complete: boolean;
}

const states = new WeakMap<H3Event, ResponseState>();

/**
 * The response state of the handler call running on `event`.
 *
 * Kept on the `H3Event` itself instead of its `context`: h3 shares a request
 * object's context between `request()` calls that reuse the same `Request`,
 * while each call still gets its own event.
 */
export function getResponseState(event: FetchEvent | H3Event): ResponseState {
  const nativeEvent = "nativeEvent" in event ? event.nativeEvent : event;

  let state = states.get(nativeEvent);
  if (!state) {
    state = {
      headersSent: false,
      shellFlushed: false,
      earlyHintsSent: false,
      redirectSent: false,
      complete: false,
    };
    states.set(nativeEvent, state);
  }

  if (!state.headersSent && nativeEvent.runtime?.node?.res?.headersSent) {
    state.headersSent = true;
  }

  return state;
}
