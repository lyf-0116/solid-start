import { type EventHandler, getRequestIP, type H3Event, type Middleware } from "h3";
import { provideRequestEvent } from "solid-js/web/storage";
import type { FetchEvent } from "./types.ts";

const FETCH_EVENT_CONTEXT = "solidFetchEvent";
const fetchEvents = new WeakMap<H3Event, FetchEvent>();

export function createFetchEvent(event: H3Event): FetchEvent {
  return {
    request: event.req,
    response: event.res,
    clientAddress: getRequestIP(event),
    locals: {},
    nativeEvent: event,
  };
}

export function getFetchEvent(h3Event: H3Event): FetchEvent {
  const cached = fetchEvents.get(h3Event);
  if (cached) return cached;

  // h3 shares an event's context with other events made from the same
  // `Request`, so a context entry can belong to a different event. Keep it for
  // the event it was made for; `request()` reusing a request gets its own.
  const contextEvent = h3Event.context[FETCH_EVENT_CONTEXT] as FetchEvent | undefined;
  const fetchEvent =
    contextEvent?.nativeEvent === h3Event ? contextEvent : createFetchEvent(h3Event);
  fetchEvents.set(h3Event, fetchEvent);
  h3Event.context[FETCH_EVENT_CONTEXT] = fetchEvent;

  return fetchEvent;
}

export function mergeResponseHeaders(h3Event: H3Event, headers: Headers) {
  for (const [key, value] of headers.entries()) {
    h3Event.res.headers.append(key, value);
  }
}

/**
 * Wrap an h3 event handler so Solid's request context is available while it runs.
 *
 * @experimental
 */
export const decorateHandler = <T extends EventHandler>(fn: T) =>
  (event => provideRequestEvent(getFetchEvent(event), () => fn(event))) as T;

/**
 * Wrap h3 middleware so Solid's request context is available while it runs.
 *
 * @experimental
 */
export const decorateMiddleware = <T extends Middleware>(fn: T) =>
  ((event, next) => provideRequestEvent(getFetchEvent(event), () => fn(event, next))) as T;
