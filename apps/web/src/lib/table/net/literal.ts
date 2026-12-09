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

const isString = (token: string): boolean => token.startsWith('"') || token.startsWith("'");
/** Relay logins and addresses need no escape beyond a quoted quote, slash or backslash. */
const unquote = (token: string): string => token.slice(1, -1).replace(/\\(.)/g, "$1");

/** Reads one value starting at `from`, and only as far as that value goes unless `whole` is asked for. */
function readAt(text: string, from: number, whole: boolean): Literal {
  const pattern = new RegExp(TOKEN);
  pattern.lastIndex = from;
  let ahead: string | null = null;
  /** The next token without taking it; empty at the end of the text. */
  const peek = (): string => {
    while (ahead === null) {
      if (pattern.lastIndex >= text.length) return "";
      const match = pattern.exec(text);
      if (!match) throw new SyntaxError("unexpected text");
      ahead = match[1] ?? null;
    }
    return ahead;
  };
  const next = (): string => {
    const token = peek();
    if (!token) throw new SyntaxError("ends too soon");
    ahead = null;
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
    next();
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

  const result = value(0);
  if (whole) {
    while (peek() === "," || peek() === ";") next();
    if (peek()) throw new SyntaxError("text after the value");
  }
  return result;
}

/** Where a snippet names its server list: `iceServers:` or `iceServers =`, the key quoted or not. */
const NAMED = /\biceServers["']?\s*[:=]/g;

/**
 * The value of a pasted snippet. When it names `iceServers`, the one value after that name is read and the code around
 * it (such as `new RTCPeerConnection({ ... })`) is ignored; otherwise the whole text must be one value.
 */
export function readLiteral(text: string): Literal {
  let failure: unknown;
  for (const match of text.matchAll(NAMED)) {
    try {
      return readAt(text, match.index + match[0].length, false);
    } catch (error) {
      // The name may sit in a comment; a later one can still be the real list.
      failure = error;
    }
  }
  if (failure) throw failure;
  return readAt(text, 0, true);
}
