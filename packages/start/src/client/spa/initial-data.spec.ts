import { sharedConfig } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";

import { seedInitialData } from "./initial-data.ts";

describe("seedInitialData", () => {
  afterEach(() => {
    delete (globalThis as any)._$HY;
  });

  it("does nothing without streamed data", () => {
    expect(seedInitialData()).toBeUndefined();
    expect(sharedConfig.has).toBeUndefined();
  });

  it("lets the first render read the streamed data and deletes each key once read", () => {
    const value = Promise.resolve({ id: 1 });
    (globalThis as any)._$HY = { r: { 'user["1"]': value } };

    const restore = seedInitialData()!;
    expect(sharedConfig.has!('user["1"]')).toBe(true);
    expect(sharedConfig.has!("other[]")).toBe(false);
    expect(sharedConfig.load!('user["1"]')).toBe(value);
    expect(sharedConfig.has!('user["1"]')).toBe(false);

    restore();
    expect(sharedConfig.has).toBeUndefined();
    expect(sharedConfig.load).toBeUndefined();
  });

  it("drops every unread key when the first render is done", () => {
    const records = { 'user["1"]': Promise.resolve({ id: 1 }), "list[]": Promise.resolve([]) };
    (globalThis as any)._$HY = { r: records };

    const restore = seedInitialData()!;
    expect(sharedConfig.load!("list[]")).toBe(records["list[]"]);

    restore();
    expect(records).toEqual({});
    expect(sharedConfig.has).toBeUndefined();
    expect(sharedConfig.load).toBeUndefined();
  });
});
