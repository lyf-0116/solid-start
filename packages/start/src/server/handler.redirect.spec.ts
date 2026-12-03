import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchEvent, PageEvent } from "./types.ts";

type StreamOptions = {
  onCompleteShell?: (options: { write: (html: string) => void }) => void;
  onCompleteAll?: (options: { write: (html: string) => void }) => void;
};

type PipeWritable = { write(payload: string): void; end(): void };

const render = vi.hoisted(() => ({
  options: undefined as StreamOptions | undefined,
  pipe: undefined as ((writable: PipeWritable) => void) | undefined,
  then: undefined as ((resolve: (html: string) => void) => void) | undefined,
}));

vi.mock("solid-js/web", async importActual => {
  const actual = await importActual<typeof import("solid-js/web")>();
  const { sharedConfig } = await import("solid-js");
  return {
    ...actual,
    renderToString(code: () => unknown) {
      sharedConfig.context = {} as any;
      code();
      return "<html>sync</html>";
    },
    renderToStream(code: () => unknown, options: StreamOptions) {
      sharedConfig.context = {} as any;
      code();
      render.options = options;
      return {
        pipe: (writable: PipeWritable) => render.pipe!(writable),
        then: (resolve: (html: string) => void) => render.then!(resolve),
      };
    },
  };
});

vi.mock("solid-start:middleware", () => ({ default: [] }));
vi.mock("./api-routes.ts", () => ({ matchAPIRoute: () => undefined }));
vi.mock("../router.tsx", () => ({ createRoutes: vi.fn() }));
vi.mock("../fns/handler.ts", () => ({ handleServerFunction: vi.fn() }));
vi.mock("./manifest/ssr-manifest.ts", () => ({ getSsrManifest: vi.fn() }));

import { createBaseHandler } from "./handler.ts";

let context!: PageEvent;

async function createHandler(
  mode: "sync" | "async" | "stream",
  options: StreamOptions = {},
  page: (context: PageEvent) => unknown = () => null,
) {
  const createPageEvent = async (event: FetchEvent) => {
    context = Object.assign(event, {
      assets: [],
      routes: [],
      complete: false,
      $islands: new Set<string>(),
    });
    return context;
  };
  return createBaseHandler(createPageEvent, page, { mode, ...options });
}

const request = () => new Request("http://localhost/page");

function redirectTo(location = "/elsewhere", status = 307) {
  context.response.status = status;
  context.response.headers.set("Location", location);
}

beforeEach(() => {
  vi.stubEnv("START_SSR", true);
  render.options = undefined;
  render.pipe = undefined;
  render.then = undefined;
});

function streamWith(shell: string): void {
  render.pipe = writable => {
    setTimeout(() => {
      render.options!.onCompleteShell?.({
        write: payload => writable.write(payload),
      });
      writable.write(shell);
      setTimeout(() => {
        render.options!.onCompleteAll?.({
          write: payload => writable.write(payload),
        });
        writable.end();
      }, 0);
    }, 0);
  };
}

describe("redirect timing", () => {
  it("answers a redirect found while rendering synchronously as a real redirect", async () => {
    const handler = await createHandler("sync", {}, () => {
      redirectTo();
      return null;
    });

    const response = await handler.fetch(request());

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/elsewhere");
    expect(await response.text()).not.toContain("window.location");
  });

  it("keeps response state with the call when the request is reused", async () => {
    let calls = 0;
    const handler = await createHandler("sync", {}, () => {
      if (++calls === 1) redirectTo();
      return null;
    });
    const req = request();

    const first = await handler.fetch(req);
    const second = await handler.fetch(req);

    expect(first.status).toBe(307);
    expect(first.headers.get("Location")).toBe("/elsewhere");
    expect(second.status).toBe(200);
    expect(second.headers.get("Location")).toBeNull();
  });

  it("answers a redirect found before the stream shell as real response headers", async () => {
    const handler = await createHandler(
      "stream",
      { onCompleteShell: () => redirectTo() },
      () => null,
    );
    streamWith("<html>shell</html>");

    const response = await handler.fetch(request());

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/elsewhere");
    // The shell has to be sent, but a late redirect script would be redundant.
    expect(await response.text()).toBe("<html>shell</html>");
  });

  it("writes a client-side redirect when the redirect arrives after the shell", async () => {
    const handler = await createHandler(
      "stream",
      { onCompleteAll: () => redirectTo() },
      () => null,
    );
    streamWith("<html>shell</html>");

    const response = await handler.fetch(request());

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(
      '<html>shell</html><script>window.location="/elsewhere"</script>',
    );
  });

  it("answers a late redirect in async mode as a real redirect", async () => {
    const handler = await createHandler("async", { onCompleteAll: () => redirectTo() }, () => null);
    render.then = resolve => {
      setTimeout(() => {
        let html = "";
        render.options!.onCompleteAll?.({
          write: payload => (html += payload),
        });
        resolve("<!doctype html>" + html);
      }, 0);
    };

    const response = await handler.fetch(request());

    expect(response.status).toBe(307);
    expect(response.headers.get("Location")).toBe("/elsewhere");
    expect(await response.text()).not.toContain("window.location");
  });
});
