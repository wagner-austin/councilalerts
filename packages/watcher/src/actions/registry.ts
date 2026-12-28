import type {
  RegisteredItemsAction,
  RegisteredBodyAction,
  RegisteredMeetingsAction,
} from "./types/index.js";

const _actions = new Map<string, RegisteredItemsAction | RegisteredMeetingsAction | RegisteredBodyAction>();

export function registerAction(
  actionType: string,
  action: RegisteredItemsAction | RegisteredMeetingsAction | RegisteredBodyAction,
): void {
  _actions.set(actionType, action);
}

export function getAction(
  actionType: string,
): RegisteredItemsAction | RegisteredMeetingsAction | RegisteredBodyAction {
  const action = _actions.get(actionType);
  if (action === undefined) {
    throw new Error(`Unknown action type: ${actionType}`);
  }
  return action;
}

export function resetActionRegistry(): void {
  _actions.clear();
}

export function listRegisteredActions(): readonly string[] {
  return Object.freeze(Array.from(_actions.keys()));
}
