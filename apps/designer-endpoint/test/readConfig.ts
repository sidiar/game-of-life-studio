import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function readRepoFile(pathFromRepoRoot: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../../../${pathFromRepoRoot}`, import.meta.url)),
    'utf8',
  );
}

/**
 * JSONC to JSON by hand: drop `//` and block comments OUTSIDE strings (the origins hold `//`), then
 * trailing commas. No JSONC parser is a dependency of this workspace, and the pin is not worth one.
 */
export function parseJsonc(text: string): unknown {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      out += char;
      if (char === '\\') out += text[++i] ?? '';
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      out += char;
    } else if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (char === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      // Without this, -1 would send `i` back to 0 and the loop would never end.
      if (end === -1) throw new Error('parseJsonc: unterminated block comment');
      i = end + 1;
    } else {
      out += char;
    }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}
