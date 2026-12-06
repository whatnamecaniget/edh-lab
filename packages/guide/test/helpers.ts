import type { GuideWriter } from "../src/writer.ts";

/** A writer that answers from a script and records every prompt it got. */
export function scripted(answers: string[]): GuideWriter & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    prompts,
    async write(prompt: string) {
      prompts.push(prompt);
      const a = answers[prompts.length - 1];
      if (a === undefined) throw new Error("scripted writer: no more answers");
      return a;
    },
  };
}
