// Typesetting (DESIGN.md sections 2 and 9): UI copy uses typographer's apostrophes. A straight one (don't, I'm,
// the week's) inside a word in JSX text or a string literal of a component is a slip. The TV (src/demo) keeps its
// own type and the data (src/data) its own text, so neither is read.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', 'src');
const SKIP = /[\\/]src[\\/](demo|data)[\\/]/;
/** a letter, a straight apostrophe, a letter: a contraction or a possessive */
const STRAIGHT = /[A-Za-z]'[A-Za-z]/;

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (p.endsWith('.tsx') && !SKIP.test(p)) out.push(p);
  }
  return out;
}

/** every piece of JSX text and every string literal in a file (import paths aside) with a straight apostrophe */
function slips(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    let text: string | null = null;
    if (ts.isJsxText(node)) text = node.text;
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent) ? null : node.text;
    else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) text = node.text;
    if (text && STRAIGHT.test(text)) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      out.push(`${relative(join(ROOT, '..'), file)}:${line + 1} ${JSON.stringify(text.trim().slice(0, 80))}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

describe('UI copy is set with curly apostrophes', () => {
  it('finds no straight apostrophe inside a word in any component (src/demo and src/data aside)', () => {
    const found = files(ROOT).flatMap(slips);
    expect(found).toEqual([]);
  });
  it('catches one when there is one', () => {
    const sf = ts.createSourceFile('x.tsx', 'const a = <p>It didn\'t load.</p>; const b = "We’re fine";', ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const texts: string[] = [];
    const visit = (n: ts.Node) => { if (ts.isJsxText(n) || ts.isStringLiteral(n)) texts.push(n.text); ts.forEachChild(n, visit); };
    visit(sf);
    expect(texts.filter((t) => STRAIGHT.test(t))).toEqual(['It didn\'t load.']);
  });
});
