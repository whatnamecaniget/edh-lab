/**
 * A logger that never prints a secret. Every line goes through `redact` with the secrets it knows (the
 * Claude token is added as soon as it is read), so a token echoed back by the SDK, an error message or a
 * debug line is replaced before it reaches the Actions log.
 */

export type LogLevel = "info" | "warn" | "error";

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
  /** Redact this value from every later line. */
  addSecret(secret: string): void;
}

export const REDACTED = "[redacted]";

/** Secrets shorter than this are ignored: redacting them would shred ordinary text. */
export const MIN_SECRET_LENGTH = 4;

/** `text` with every occurrence of every secret replaced by REDACTED (longest secret first). */
export function redact(text: string, secrets: readonly string[]): string {
  const usable = secrets.filter((s) => s.length >= MIN_SECRET_LENGTH).sort((a, b) => b.length - a.length);
  let out = text;
  for (const s of usable) out = out.split(s).join(REDACTED);
  return out;
}

export type LogSink = (level: LogLevel, line: string) => void;

/** Default sink: info to stdout, warnings and errors to stderr. */
export const consoleSink: LogSink = (level, line) => {
  if (level === "info") process.stdout.write(`${line}\n`);
  else process.stderr.write(`${level === "warn" ? "warning" : "error"}: ${line}\n`);
};

export function createLogger(opts: { secrets: readonly string[]; sink?: LogSink }): Logger {
  const secrets = [...opts.secrets];
  const sink = opts.sink ?? consoleSink;
  const emit = (level: LogLevel) => (msg: string) => sink(level, redact(msg, secrets));
  return {
    info: emit("info"),
    warn: emit("warn"),
    error: emit("error"),
    addSecret: (s) => {
      if (s.length >= MIN_SECRET_LENGTH && !secrets.includes(s)) secrets.push(s);
    },
  };
}
