import { Inject, Injectable, Logger } from '@nestjs/common';

import type { LlmToolCall, LlmToolDeclaration } from '../llm/llm-provider';

import { CONVERSATION_TOOLS, ConversationTool } from './conversation-tool';
import type { ToolContext, ToolOutcome } from './conversation-tool';

/** Longest a tool may take before the turn goes on without it. */
export const TOOL_TIMEOUT_MS = 8000;

/** What the model is told when a tool failed: the same words as "the service is not available". */
const UNAVAILABLE: ToolOutcome = { result: { status: 'unavailable' }, continueWithResult: true };

/**
 * The tools of the conversation by name (Strategy lookup). A tool that throws, does not answer in time
 * or does not exist never breaks the turn: the model is told it is unavailable and writes a calm
 * line. The log holds the tool's name only, never its arguments (FR-029).
 */
@Injectable()
export class ConversationToolRegistry {
  private readonly logger = new Logger(ConversationToolRegistry.name);
  private readonly byName = new Map<string, ConversationTool>();

  constructor(
    @Inject(CONVERSATION_TOOLS) tools: ConversationTool[],
    private readonly timeoutMs: number = TOOL_TIMEOUT_MS,
  ) {
    for (const tool of tools) {
      const { name } = tool.declaration;
      if (this.byName.has(name)) throw new Error(`two tools are named ${name}`);
      this.byName.set(name, tool);
    }
  }

  /** What the model is told it may call. */
  declarations(): LlmToolDeclaration[] {
    return [...this.byName.values()].map((tool) => tool.declaration);
  }

  async run(call: LlmToolCall, context: ToolContext): Promise<ToolOutcome> {
    const tool = this.byName.get(call.name);
    if (!tool) {
      this.logger.warn('the model called a tool that does not exist');
      return UNAVAILABLE;
    }
    const deadline = AbortSignal.timeout(this.timeoutMs);
    const signal = AbortSignal.any([context.signal, deadline]);
    try {
      return await Promise.race([
        tool.execute(call.args, { ...context, signal }),
        new Promise<never>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('tool did not answer in time')), {
            once: true,
          });
        }),
      ]);
    } catch (error) {
      if (context.signal.aborted) throw error;
      this.logger.warn(`tool ${call.name} failed: ${deadline.aborted ? 'timeout' : 'error'}`);
      return UNAVAILABLE;
    }
  }
}
