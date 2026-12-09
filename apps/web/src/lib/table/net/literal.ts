/**
 * Reads a pasted JavaScript or JSON data literal without evaluating anything: arrays, objects, strings, numbers,
 * true, false and null, plus what a dashboard snippet adds (bare keys, trailing commas, comments). Anything else
 * (calls, operators, template strings) throws.
 */
export type Literal = string | number | boolean | null | Literal[] | Map<string, Literal>;

const MAX_DEPTH = 6;
const TOKEN =
  /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|-?\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|[{}[\]:,;=])/y;
const WORDS = new Map<string, boolean | null>([
  ["true", true],
  ["false", false],
  ["null", null],
]);

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  const pattern = new RegExp(TOKEN);
  while (pattern.lastIndex < text.length) {
    const match = pattern.exec(text);
    if (!match) throw new SyntaxError("unexpected text");
    if (match[1] !== undefined) tokens.push(match[1]);
  }
  return tokens;
}

const isString = (token: string): boolean => token.startsWith('"') || token.startsWith("'");
/** Relay logins and addresses need no escape beyond a quoted quote, slash or backslash. */
const unquote = (token: string): string => token.slice(1, -1).replace(/\\(.)/g, "$1");

/** The value of a snippet such as `[...]`, `iceServers: [...],` or `const iceServers = [...];`. */
export function readLiteral(text: string): Literal {
  const tokens = tokenize(text);
  let at = 0;
  const peek = (): string => tokens[at] ?? "";
  const next = (): string => {
    const token = tokens[at++];
    if (token === undefined) throw new SyntaxError("ends too soon");
    return token;
  };
  const expect = (wanted: string): void => {
    if (next() !== wanted) throw new SyntaxError(`expected ${wanted}`);
  };

  /** Reads comma-separated items up to `close`; a trailing comma is allowed. */
  const list = (close: string, item: () => void): void => {
    while (peek() !== close) {
      item();
      if (peek() !== close) expect(",");
    }
    at++;
  };

  const value = (depth: number): Literal => {
    if (depth > MAX_DEPTH) throw new SyntaxError("nested too deeply");
    const token = next();
    if (token === "[") {
      const items: Literal[] = [];
      list("]", () => items.push(value(depth + 1)));
      return items;
    }
    if (token === "{") {
      const fields = new Map<string, Literal>();
      list("}", () => {
        const key = next();
        if (!isString(key) && !/^[A-Za-z_$]/.test(key)) throw new SyntaxError("bad key");
        expect(":");
        fields.set(isString(key) ? unquote(key) : key, value(depth + 1));
      });
      return fields;
    }
    if (isString(token)) return unquote(token);
    if (/^-?\d/.test(token)) return Number(token);
    const word = WORDS.get(token);
    if (word === undefined) throw new SyntaxError("not a value");
    return word;
  };

  if (["const", "let", "var"].includes(peek())) at++;
  if (peek() === "iceServers") {
    at++;
    if (next() !== ":" && tokens[at - 1] !== "=") throw new SyntaxError("expected : or =");
  }
  const result = value(0);
  while (peek() === "," || peek() === ";") at++;
  if (at < tokens.length) throw new SyntaxError("text after the value");
  return result;
}
