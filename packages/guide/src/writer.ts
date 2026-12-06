/**
 * What the guide pipeline needs from a model: one prompt in, the answer text out. The real implementation
 * (`sdk-writer.ts`) wraps the Claude Agent SDK; tests use scripted writers. A writer throws on transport or
 * auth failures (those are not retried); a bad guide is a normal answer that the checker rejects.
 */
export interface GuideWriter {
  write(prompt: string): Promise<string>;
}
