import { afterEach, describe, expect, it } from "vitest";
import {
  getAction,
  listRegisteredActions,
  registerAction,
  resetActionRegistry,
} from "../../src/actions/registry.js";
import type {
  ItemsActionFn,
  RegisteredItemsAction,
} from "../../src/actions/types/index.js";

const fakeAction: ItemsActionFn = async () => ({
  type: "transcribe_meeting",
  attempted: 0,
  succeeded: 0,
  jobIds: [],
  succeededItemKeys: [],
  terminallyFailedItemKeys: [],
  pendingItemKeys: [],
  failures: [],
});

describe("action registry", () => {
  afterEach(() => {
    resetActionRegistry();
  });

  it("registers and looks up an items-kind action", () => {
    const registered: RegisteredItemsAction = { kind: "items", fn: fakeAction };
    registerAction("test_action", registered);
    expect(getAction("test_action")).toBe(registered);
  });

  it("throws for an unknown action type", () => {
    expect(() => getAction("nope")).toThrow("Unknown action type: nope");
  });

  it("snapshots registered action types", () => {
    registerAction("a", { kind: "items", fn: fakeAction });
    registerAction("b", { kind: "items", fn: fakeAction });
    const snapshot = listRegisteredActions();
    expect(snapshot).toEqual(["a", "b"]);
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it("resetActionRegistry clears all entries", () => {
    registerAction("a", { kind: "items", fn: fakeAction });
    resetActionRegistry();
    expect(listRegisteredActions()).toEqual([]);
  });

  it("registering the same action type overwrites the previous handler", () => {
    const first: RegisteredItemsAction = {
      kind: "items",
      fn: async () => ({
        type: "transcribe_meeting",
        attempted: 0,
        succeeded: 0,
        jobIds: [],
        succeededItemKeys: [],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      }),
    };
    const second: RegisteredItemsAction = {
      kind: "items",
      fn: async () => ({
        type: "transcribe_meeting",
        jobIds: [],
        attempted: 1,
        succeeded: 1,
        succeededItemKeys: ["k"],
        terminallyFailedItemKeys: [],
        pendingItemKeys: [],
        failures: [],
      }),
    };
    registerAction("dup", first);
    registerAction("dup", second);
    expect(getAction("dup")).toBe(second);
  });
});
