/**
 * The owner's Claude token. It is read from this one environment variable (the repository secret of the same
 * name, passed to the guide step only) and nowhere else: no file, no argument, no other variable. The Agent
 * SDK's Claude Code process inherits it from the environment; this module only checks it is there so a run
 * without the secret fails at once with a message saying how to add it.
 */

export const TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";

export class MissingTokenError extends Error {}

export function readToken(env: Readonly<Record<string, string | undefined>>): string {
  const v = env[TOKEN_ENV];
  if (v === undefined || v.trim() === "") {
    throw new MissingTokenError(
      `${TOKEN_ENV} is not set. Add it as a repository secret (repo Settings > Secrets and variables > ` +
        "Actions > New repository secret); docs/guide-notes.md says how to make the token.",
    );
  }
  return v.trim();
}
