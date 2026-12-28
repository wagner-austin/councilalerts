import type { ProcessParserDeps } from "./parsers/registry.js";
import type { ActionContext } from "./actions/types/index.js";

let _parserContext: ProcessParserDeps | undefined;
let _actionContext: ActionContext | undefined;

export function setParserContext(ctx: ProcessParserDeps): void {
  _parserContext = ctx;
}

export function setActionContext(ctx: ActionContext): void {
  _actionContext = ctx;
}

export function resetContexts(): void {
  _parserContext = undefined;
  _actionContext = undefined;
}

export function getParserContext(): ProcessParserDeps {
  if (_parserContext === undefined) {
    throw new Error(
      "ParserContext not initialized — call setParserContext() at startup",
    );
  }
  return _parserContext;
}

export function getActionContext(): ActionContext {
  if (_actionContext === undefined) {
    throw new Error(
      "ActionContext not initialized — call setActionContext() at startup",
    );
  }
  return _actionContext;
}
