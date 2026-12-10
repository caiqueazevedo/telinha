// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");

const scriptKinds: Record<string, ts.ScriptKind> = {
  ts: ts.ScriptKind.TS,
  mts: ts.ScriptKind.TS,
  cts: ts.ScriptKind.TS,
  tsx: ts.ScriptKind.TSX,
  js: ts.ScriptKind.JS,
  mjs: ts.ScriptKind.JS,
  cjs: ts.ScriptKind.JS,
  jsx: ts.ScriptKind.JSX,
};

const skippedPath =
  /(^|\/)(node_modules|dist|vendor|vendored|pdfjs|\.github|\.worktrees|\.claude)\/|\.min\.|^[^/]*\.config\.[cm]?[jt]s$/;

const allowedDirective =
  /^(\/\/\/\s*<reference\b|(\/\/|\/\*)!?\s*(biome-ignore|eslint-disable|@ts-expect-error|@ts-ignore|prettier-ignore|@vitest-environment|@license|@preserve))/;

const allowedHtmlComment =
  /^<!--(@[a-z][\w/-]*|\s*(apps|tools|guides):(start|end)|\s*biome-ignore\b[\s\S]*|\s*\[?html-validate-[\w-]+[^\]]*\]?|\s*prettier-ignore)\s*-->$/;

const lineOf = (text: string, offset: number) => text.slice(0, offset).split("\n").length;

const scriptComments = (text: string, kind: ts.ScriptKind): { offset: number; text: string }[] => {
  const source = ts.createSourceFile("scan", text, ts.ScriptTarget.Latest, false, kind);
  const found = new Map<number, string>();
  const collect = (ranges: ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) found.set(range.pos, text.slice(range.pos, range.end));
  };
  const visit = (node: ts.Node) => {
    if (ts.isJSDoc(node) || ts.isJsxText(node)) return;
    const children = node.getChildren(source);
    if (children.length === 0 || node.kind === ts.SyntaxKind.EndOfFileToken) {
      collect(ts.getLeadingCommentRanges(text, node.pos));
      collect(ts.getTrailingCommentRanges(text, node.pos));
      if (node.kind === ts.SyntaxKind.EndOfFileToken) return;
    }
    for (const child of children) visit(child);
  };
  visit(source);
  return [...found].sort(([a], [b]) => a - b).map(([offset, comment]) => ({ offset, text: comment }));
};

const cssComments = (text: string): { offset: number; text: string }[] => {
  const found: { offset: number; text: string }[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === '"' || char === "'") {
      i++;
      while (i < text.length && text[i] !== char) i += text[i] === "\\" ? 2 : 1;
      i++;
    } else if (char === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      found.push({ offset: i, text: text.slice(i, stop) });
      i = stop;
    } else {
      i++;
    }
  }
  return found;
};

const htmlComments = (text: string): { offset: number; text: string }[] => {
  const found: { offset: number; text: string }[] = [];
  for (const match of text.matchAll(/<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    const [whole, tag, attributes = "", body = ""] = match;
    const start = match.index ?? 0;
    if (!tag) {
      if (!allowedHtmlComment.test(whole)) found.push({ offset: start, text: whole });
      continue;
    }
    const bodyOffset = start + whole.indexOf(">") + 1;
    const inner =
      tag.toLowerCase() === "style"
        ? cssComments(body)
        : /type=["']?(application\/(ld\+)?json|importmap)/i.test(attributes)
          ? []
          : scriptComments(body, ts.ScriptKind.JS);
    for (const comment of inner) found.push({ offset: bodyOffset + comment.offset, text: comment.text });
  }
  return found;
};

const rustComments = (text: string): { offset: number; text: string }[] => {
  const found: { offset: number; text: string }[] = [];
  let i = 0;
  while (i < text.length) {
    const raw = /^b?r(#*)"/.exec(text.slice(i, i + 260));
    if (raw && !/\w/.test(text[i - 1] ?? "")) {
      const close = `"${raw[1]}`;
      const end = text.indexOf(close, i + raw[0].length);
      i = end < 0 ? text.length : end + close.length;
    } else if (text[i] === '"') {
      i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      i++;
    } else if (text[i] === "'") {
      if (text[i + 1] === "\\") {
        const end = text.indexOf("'", i + 3);
        i = end < 0 ? text.length : end + 1;
      } else {
        const width = (text.codePointAt(i + 1) ?? 0) > 0xffff ? 2 : 1;
        i += text[i + 1 + width] === "'" ? width + 2 : 1;
      }
    } else if (text.startsWith("//", i)) {
      const end = text.indexOf("\n", i);
      const stop = end < 0 ? text.length : end;
      found.push({ offset: i, text: text.slice(i, stop) });
      i = stop;
    } else if (text.startsWith("/*", i)) {
      let depth = 0;
      let j = i;
      do {
        if (text.startsWith("/*", j)) {
          depth++;
          j += 2;
        } else if (text.startsWith("*/", j)) {
          depth--;
          j += 2;
        } else {
          j++;
        }
      } while (depth > 0 && j < text.length);
      found.push({ offset: i, text: text.slice(i, j) });
      i = j;
    } else {
      i++;
    }
  }
  return found;
};

const commentsIn = (path: string, text: string) => {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  const kind = scriptKinds[extension];
  if (kind !== undefined) return scriptComments(text, kind);
  if (extension === "css") return cssComments(text);
  if (extension === "html") return htmlComments(text);
  if (extension === "rs") return rustComments(text);
  return [];
};

const trackedSources = () =>
  execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf-8" })
    .split("\0")
    .filter((path) => /\.(m?[jt]sx?|c[jt]s|css|html|rs)$/.test(path) && !skippedPath.test(path));

describe("no comments in source", () => {
  it("scans the tracked sources", () => {
    expect(trackedSources().length).toBeGreaterThan(0);
  });

  it("allows only tool directives and layout markers", () => {
    const hits = trackedSources().flatMap((path) => {
      const text = readFileSync(join(root, path), "utf-8").replaceAll("\r\n", "\n");
      return commentsIn(path, text)
        .filter((comment) => !allowedDirective.test(comment.text) && !allowedHtmlComment.test(comment.text))
        .map(
          (comment) =>
            `${path}:${lineOf(text, comment.offset)} ${comment.text.slice(0, 80).split("\n", 1).join("")}`,
        );
    });
    expect(hits).toEqual([]);
  });

  it("flags line, block, doc and markup comments but keeps directives", () => {
    const script = [
      "#!/usr/bin/env node",
      '/// <reference types="vite/client" />',
      "// biome-ignore lint/style: reason",
      "const a = 1; // trailing",
      "/** doc */",
      "export const b = `// not a comment` + a;",
      "/* block */",
    ].join("\n");
    expect(
      scriptComments(script, ts.ScriptKind.TS)
        .map((comment) => comment.text)
        .filter((text) => !allowedDirective.test(text)),
    ).toEqual(["// trailing", "/** doc */", "/* block */"]);
    expect(
      cssComments('a::before { content: "/* no */"; } /* yes */').map((comment) => comment.text),
    ).toEqual(["/* yes */"]);
    expect(
      htmlComments(
        '<!--@head--><!--@tools/merge--><!-- biome-ignore lint/a11y: reason --><!-- note --><script>// inline\nconst x = "<!-- no -->";</script><style>/* css */</style>',
      ).map((comment) => comment.text),
    ).toEqual(["<!-- note -->", "// inline", "/* css */"]);
    const rust = [
      "/// doc",
      'fn f<\'a>(s: &\'a str) -> char { let _ = "// no"; let _ = r#"/* no */"#; \'"\' }',
      "/* outer /* inner */ still */ let c = '\\''; // tail",
    ].join("\n");
    expect(rustComments(rust).map((comment) => comment.text)).toEqual([
      "/// doc",
      "/* outer /* inner */ still */",
      "// tail",
    ]);
  });
});
