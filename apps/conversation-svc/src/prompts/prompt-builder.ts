import { VIDEO_LIMITS } from '@echo-lingo/contracts';
import type { CefrLevel } from '@echo-lingo/contracts';

import type { ImageState } from '../images/image-state';
import type { ConversationModeStrategy, ModeContext } from '../modes/conversation-mode.strategy';
import type { MessageVideoRecord } from '../persistence/records';
import { quoteData } from '../videos/quote-data';
import type { VideoState } from '../videos/video-state';

import type { PromptBundle } from './prompt-bundle';

/**
 * Builder pattern (https://refactoring.guru/design-patterns/builder): assembles the partner's
 * system instruction step by step from the versioned prompt files (research R6) — persona →
 * learner level → correction style → reply length → safety → the mode's own part. Each step is
 * optional for a caller, and `standard()` gives the order every conversation uses.
 */
export class PromptBuilder {
  private readonly sections: string[] = [];

  constructor(private readonly bundle: PromptBundle) {}

  /**
   * The usual instruction for a learner level and a conversation mode; `context` lets the mode add
   * its per-conversation text (feature 005). The level section always follows the learner's level.
   */
  static standard(
    bundle: PromptBundle,
    level: CefrLevel,
    mode: ConversationModeStrategy,
    context: ModeContext = { level },
    videos?: VideoState,
    images?: { state: ImageState; cannotSee: boolean },
  ): string {
    const builder = new PromptBuilder(bundle).persona().level(level).correction().length().safety();
    if (videos) builder.video(videos);
    if (images) builder.image(images.state, images.cannotSee);
    return builder.mode(mode, { ...context, level }).build();
  }

  /**
   * Feature 006: the usual instruction plus the follow-up after a watched video. The card's title,
   * channel and description are the only things the partner may use, as quoted data.
   */
  static followUp(
    bundle: PromptBundle,
    level: CefrLevel,
    mode: ConversationModeStrategy,
    context: ModeContext,
    card: Pick<MessageVideoRecord, 'title' | 'channel' | 'description'>,
  ): string {
    const data = [
      `Title: ${quoteData(card.title, VIDEO_LIMITS.TITLE_MAX)}`,
      `Channel: ${quoteData(card.channel, VIDEO_LIMITS.CHANNEL_MAX)}`,
      `Description: ${quoteData(card.description, VIDEO_LIMITS.DESCRIPTION_MAX)}`,
    ].join('\n');
    const standard = PromptBuilder.standard(bundle, level, mode, context);
    return [standard, bundle.part('video-follow-up'), data].join('\n\n');
  }

  persona(): this {
    return this.add(this.bundle.part('persona'));
  }

  /**
   * The learner's level (data-model.md Session.cefr_level, fixed for the session): the common
   * introduction of `levels` plus only that level's section.
   */
  level(level: CefrLevel): this {
    return this.add(levelSection(this.bundle.part('levels'), level));
  }

  /** Recast rules (US3): show the correct form inside the reply, never lecture. */
  correction(): this {
    return this.add(this.bundle.part('correction'));
  }

  length(): this {
    return this.add(this.bundle.part('length'));
  }

  safety(): this {
    return this.add(this.bundle.part('safety'));
  }

  /**
   * Feature 006: when and how to offer a video, then what the history says about earlier offers.
   * Only a `reply` has it; the opener has no tools.
   */
  video(state: VideoState): this {
    const lines = [this.bundle.part('video')];
    if (state.pendingOffer) {
      lines.push(`Pending video offer: "${quoteTopic(state.pendingOffer)}"`);
    }
    if (state.declined.length > 0) {
      const topics = state.declined.map((topic) => `"${quoteTopic(topic)}"`).join(', ');
      lines.push(`Do not offer a video about these topics again yet: ${topics}`);
    }
    return this.add(lines.join('\n\n'));
  }

  /**
   * Feature 007: when a picture helps and how to speak about pictures, then what the history says: a
   * picture shown lately (the frequency rule) and the pictures now in front of the learner. Only a
   * `reply` has it; the opener has no tools.
   */
  image(state: ImageState, cannotSee = false): this {
    const lines = [this.bundle.part('image')];
    if (state.shownRecently) {
      lines.push(
        'A picture was shown in one of your last two replies: do not call show_image unless the learner asks to see a picture.',
      );
    }
    if (state.upload) {
      lines.push(
        'The learner shared a photo of their own, and it is the picture in front of them now.',
      );
      lines.push(
        cannotSee
          ? 'You cannot see that photo any more (it is not kept after the conversation or a long pause): do not describe it. Say so kindly and ask the learner to tell you about it.'
          : 'You can see the photo as an attached image: speak only about what is really in it.',
      );
    } else if (state.current.length > 0) {
      const subjects = state.current.map((row) => `"${quoteTopic(row.subject ?? 'photo')}"`);
      lines.push(`Pictures in front of the learner now: ${subjects.join(', ')}.`);
      lines.push(
        cannotSee
          ? 'You cannot see these pictures right now: do not describe what is in them.'
          : 'You can see these pictures as attached images: speak only about what is really in them.',
      );
    }
    return this.add(lines.join('\n\n'));
  }

  /** The mode's prompt files, then its per-conversation text when a context is given. */
  mode(strategy: ConversationModeStrategy, context?: ModeContext): this {
    for (const part of strategy.promptParts) this.add(this.bundle.part(part));
    if (context) for (const section of strategy.instructions(context)) this.add(section);
    return this;
  }

  build(): string {
    return this.sections.join('\n\n');
  }

  private add(section: string): this {
    this.sections.push(section);
    return this;
  }
}

/** A stored topic inside a prompt line: no quotes or line breaks that could end the line early. */
function quoteTopic(topic: string): string {
  return topic.replaceAll('"', '').replaceAll(/\s+/g, ' ').trim();
}

/** `levels` = introduction (with `{{level}}`) + one `### <level>` section per CEFR level. */
function levelSection(levels: string, level: CefrLevel): string {
  const [intro = '', ...sections] = levels.split(/^### /m);
  const own = sections.find((section) => section.startsWith(`${level}\n`));
  if (!own) throw new Error(`Prompt part "levels" has no section for ${level}`);
  const rules = own.slice(level.length).trim();
  const heading = `### How to speak at ${level}`;
  return [intro.replaceAll('{{level}}', level).trim(), heading, rules].join('\n\n');
}
