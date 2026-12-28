import { join, resolve, sep } from "node:path";

import ts from "typescript";

export interface SearchedSelectors {

  readonly files: number;

  readonly known: readonly string[];

  readonly computed: readonly string[];
}

function searches(checker: ts.TypeChecker, call: ts.CallExpression): boolean {
  const callee = call.expression;
  if (ts.isPropertyAccessExpression(callee)) {
    return callee.name.text === "find" && checker.getTypeAtLocation(callee.expression).getSymbol()?.name === "Cheerio";
  }
  return checker.getTypeAtLocation(callee).getSymbol()?.name === "CheerioAPI";
}

export function searchedSelectors(root: string): SearchedSelectors {
  const sources = join(root, "src") + sep;
  const config = join(root, "tsconfig.json");
  const { options, fileNames } = ts.parseJsonConfigFileContent(
    ts.readConfigFile(config, (path) => ts.sys.readFile(path)).config,
    ts.sys,
    root,
    { noEmit: true, incremental: false, composite: false },
  );
  const program = ts.createProgram(
    fileNames.filter((name) => resolve(name).startsWith(sources)),
    options,
  );
  const checker = program.getTypeChecker();
  const known = new Set<string>();
  const computed = new Set<string>();
  const visit = (node: ts.Node): void => {
    const argument = ts.isCallExpression(node) && searches(checker, node) ? node.arguments[0] : undefined;
    if (argument !== undefined) {
      const type = checker.getTypeAtLocation(argument);
      for (const part of type.isUnion() ? type.types : [type]) {
        if (part.isStringLiteral()) {
          known.add(part.value);
        } else if ((part.flags & ts.TypeFlags.StringLike) !== 0) {
          computed.add(argument.getText());
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  const files = program.getSourceFiles().filter((file) => resolve(file.fileName).startsWith(sources));
  files.forEach(visit);
  return { files: files.length, known: [...known].sort(), computed: [...computed].sort() };
}
