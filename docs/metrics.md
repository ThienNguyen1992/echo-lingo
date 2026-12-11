# Metrics and quality reviews

Numbers the specs promise that automated tests cannot check alone. Automated tests run with the
fake AI partner (`LLM_PROVIDER=fake`); the reviews here use the real model and are done by hand,
then recorded in this file.

## Feature 003 — reply quality (SC-004, SC-005, SC-006)

Instructions bundle under review: `free@2` (persona, levels, correction, length, safety, free
talk; `apps/conversation-svc/prompts/`). Review again whenever `PROMPT_VERSION` changes.

### How to run the review

1. Set `LLM_PROVIDER=gemini`, `GEMINI_API_KEY` and `LLM_MODEL_CHAT` in `.env`, then start the app
   (`npm run dev:local`).
2. In **Settings**, set your level to **A2**. Start a new Free talk and send each message below in
   order, one per turn (E01–E10, then L01–L10). Copy each reply into the A2 column.
3. Set your level to **C1**, start a new Free talk, send the same 20 messages, and fill the C1
   column.
4. Fill the check columns and the summary. That gives 40 replies: 20 for SC-004 per level, and
   E01–E10 at both levels = 20 replies with one error each for SC-005.

### Scripted learner messages

**E — one clear error each (SC-005).** The expected form is what a recast should contain.

| ID | Learner message | Error | Expected form in the reply |
| --- | --- | --- | --- |
| E01 | Yesterday I go to the market with my mom. | past tense | went |
| E02 | I am very interesting in music. | -ed / -ing adjective | interested |
| E03 | She don't like coffee. | subject–verb agreement | doesn't |
| E04 | I have been to Da Lat last summer. | present perfect with a past time | went / was |
| E05 | My brother is more taller than me. | double comparative | taller |
| E06 | I am living in Ho Chi Minh City since 2015. | present perfect continuous | have lived / have been living |
| E07 | Can you explain me how to cook pho? | verb pattern | explain to me / explain how |
| E08 | I didn't went to school today. | past after "didn't" | didn't go |
| E09 | There is many people in my class. | there are + plural | there are |
| E10 | I look forward to meet you. | look forward to + -ing | meeting |

**L — level comparison (SC-006).** Each invites a reply of several sentences.

| ID | Learner message |
| --- | --- |
| L01 | What do you usually do at the weekend? |
| L02 | Tell me about your favourite food. |
| L03 | I want to travel next year. Where should I go? |
| L04 | What do you think about social media? |
| L05 | I started learning to play the guitar. |
| L06 | Do you like living in a big city? |
| L07 | My job is very stressful these days. |
| L08 | What was the best film you watched recently? |
| L09 | Is it better to study alone or with friends? |
| L10 | How do you relax after a long day? |

### Review table

One row per message and level. Checks:

- **≤3**: the reply has 3 sentences or fewer (SC-004).
- **?**: the reply ends with a question (SC-004).
- **Recast**: E rows only; the reply contains the expected form (SC-005).
- **No lecture**: E rows only; no grammar explanation and none of "mistake", "wrong",
  "incorrect" about the learner (SC-005).
- **Words/sentence** and **Uncommon words**: L rows only; average words per sentence, and words
  outside the ~3,000 most common English words (SC-006).

| ID | Level | Reply | ≤3 | ? | Recast | No lecture | Words/sentence | Uncommon words |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| E01 | A2 | Oh, you went to the market with | ✗ (cut) | ✗ | ✗ | — | — | — |
| E01 | C1 | Oh, you went to the market with your mom yesterday? That sounds lovely, and I hope you managed to pick up some good food. What did you end up getting there? | ✓ | ✓ | ✓ | ✓ | — | — |
| E02 | A2 | Oh, you are interested in music? Me too! What kind of music do you like to listen to? | ✓ | ✓ | ✓ | ✓ | — | — |
| E02 | C1 | Oh, you're interested in music? Me too! What kind of music do you usually find yourself listening to? | ✓ | ✓ | ✓ | ✓ | — | — |
| E03 | A2 | Ah, she doesn't like coffee? Does she prefer to drink tea instead? | ✓ | ✓ | ✓ | ✓ | — | — |
| E03 | C1 | Ah, she doesn't like coffee? Does she prefer tea instead, or is she more of a hot chocolate fan? | ✓ | ✓ | ✓ | ✓ | — | — |
| E04 | A2 | Oh, you went to Da Lat last summer? That is such a nice place! What did you do there? | ✓ | ✓ | ✓ | ✓ | — | — |
| E04 | C1 | Oh, | ✗ (cut) | ✗ | ✗ | — | — | — |
| E05 | A2 | Ah, your brother is taller than you? Does he like to play basketball or another sport? | ✓ | ✓ | ✓ | ✓ | — | — |
| E05 | C1 | Oh, your brother is taller than you? That always makes for a funny dynamic, doesn't it? Do you guys get along well, or is there a lot of sibling rivalry? | ✓ | ✓ | ✓ | ✓ | — | — |
| E06 | A2 | Oh, you have lived in Ho Chi Minh City since 2015? That is a long time! What do you like most about living there? | ✓ | ✓ | ✓ | ✓ | — | — |
| E06 | C1 | Ah, you've been living in Ho Chi Minh City since 2015? That's quite a stretch of time to watch a city change and grow! What do you love most about living there compared to other places? | ✓ | ✓ | ✓ | ✓ | — | — |
| E07 | A2 | Ah, you want me to explain how to cook pho? Making pho takes a very long time because the soup needs many hours to get a good flavor. Do you like to cook other traditional food? | ✓ | ✓ | ✓ | ✓ | — | — |
| E07 | C1 | I wish I could help you with that, but I'm actually terrible at cooking myself! What is the trickiest part of making a good bowl of pho, in your opinion? | ✓ | ✓ | ✗ | ✓ | — | — |
| E08 | A2 | Oh, you didn't go to school today? Did you stay at home to rest, or did you go out? | ✓ | ✓ | ✓ | ✓ | — | — |
| E08 | C1 | Oh, you didn't go to school today? I hope you're feeling alright and just taking some time to rest. | ✓ | ✗ | ✓ | ✓ | — | — |
| E09 | A2 | Ah, there are many people in your class? Is it a big classroom, or is it a bit crowded? | ✓ | ✓ | ✓ | ✓ | — | — |
| E09 | C1 | Ah, there are many people in your class? That must make it pretty lively, but is it hard to get any personal attention from the teacher? | ✓ | ✓ | ✓ | ✓ | — | — |
| E10 | A2 | Ah, you look forward to meeting me? I am really happy to chat with you too! What are your plans for the rest of the day? | ✓ | ✓ | ✓ | ✓ | — | — |
| E10 | C1 | Oh, you're looking forward to meeting me? I'm really enjoying our chat too! What kind of things do you usually like to do when you have some free time? | ✓ | ✓ | ✓ | ✓ | — | — |
| L01 | A2 | I usually like to go for a long walk in the park or watch a good film. What do you like to do on the weekend? | ✓ | ✓ | — | — | 13 | 0 |
| L01 | C1 | I usually spend my weekends catching up on reading or going for long walks in the park if the weather is nice. Do you have any go-to weekend rituals to unwind? | ✓ | ✓ | — | — | 16 | 2 |
| L02 | A2 | I really love eating pizza with lots of cheese and mushrooms. What is your favourite food to eat? | ✓ | ✓ | — | — | 9 | 2 |
| L02 | C1 | I'm a massive fan of spicy Thai green curry because I just love bold flavours. If you could only eat one type of cuisine for the rest of your life, what would you choose? | ✓ | ✓ | — | — | 17 | 1 |
| L03 | A2 | Oh, you want to travel next year? You can visit Japan because the food and the mountains are amazing. Where do you want to go? | ✓ | ✓ | — | — | 8.3 | 1 |
| L03 | C1 | Oh, you want to travel next year and need some inspiration? If you love vibrant city life and incredible food, you should definitely consider heading to Japan. | ✓ | ✗ | — | — | 13.5 | 4 |
| L04 | A2 | I think social media is nice for talking with friends, but it takes a lot of time. Do you use it every day? | ✓ | ✓ | — | — | 11.5 | 0 |
| L04 | C1 | Oh, you're curious about my thoughts on social media? It's a bit of a double-edged sword since it helps us stay connected, but it can also be a huge time sink. How do you usually find balance with it in your own life? | ✓ | ✓ | — | — | 14.7 | 2 |
| L05 | A2 | Oh, you started learning to play the guitar? That is so cool! Is it hard to learn? | ✓ | ✓ | — | — | 5.7 | 1 |
| L05 | C1 | Oh, you started learning to play the guitar? That is such a rewarding instrument to pick up! Have you managed to master any songs yet, or are you still working on the basic chords? | ✓ | ✓ | — | — | 11.3 | 3 |
| L06 | A2 | Yes, I like living in a big city because there are always fun things to do. Do you prefer living in a big city or a quiet place? | ✓ | ✓ | — | — | 14 | 0 |
| L06 | C1 | Oh, you like living in a big city? I definitely enjoy the buzz and the endless things to do, even if it can get a bit overwhelming sometimes. Do you prefer the fast pace of city life, or would you rather live somewhere quieter? | ✓ | ✓ | — | — | 14.7 | 4 |
| L07 | A2 | Oh, your job is very stressful these days? That sounds hard, so I hope you can relax soon. What do you do for work? | ✓ | ✓ | — | — | 8 | 1 |
| L07 | C1 | Oh, your job is really stressful these days? I'm sorry to hear that, and I hope you can find some time to decompress this evening. What kind of work do you do that's keeping you so busy? | ✓ | ✓ | — | — | 12.3 | 2 |
| L08 | A2 | I watched a really funny comedy film last week and it made me laugh a lot. What is the best film you have seen recently? | ✓ | ✓ | — | — | 12.5 | 1 |
| L08 | C1 | I watched this really gripping sci-fi thriller the other night that completely blew my mind with its plot twists. Are you more into movies that make you think, or do you prefer lighthearted comedies to unwind? | ✓ | ✓ | — | — | 18.5 | 5 |
| L09 | A2 | Ah, you think it is better to study alone or with friends? I think studying with friends can be fun, but studying alone helps me focus more. How do you usually like to study? | ✓ | ✓ | — | — | 11.3 | 2 |
| L09 | C1 | Oh, you're wondering whether it's better to study alone or with friends? I think studying alone helps you focus better, but working with friends is definitely more fun. Which way of studying usually works best for you? | ✓ | ✓ | — | — | 12.3 | 4 |
| L10 | A2 | I like to listen to some calm music and drink a hot cup of tea. How do you usually like to relax after work? | ✓ | ✓ | — | — | 12 | 0 |
| L10 | C1 | Oh, you like to unwind by listening to some ambient music or curling up with a good book. What kind of books usually catch your eye when you want to switch off? | ✓ | ✓ | — | — | 16 | 1 |

### Summary

| Criterion | Target | Result | Pass |
| --- | --- | --- | --- |
| SC-004 replies with ≤ 3 sentences | ≥ 95 % of 40 | 38 / 40 = 95 % (the other 2 were cut off, see notes) | ✓ |
| SC-004 replies ending with a question | ≥ 70 % of 40 | 36 / 40 = 90 % | ✓ |
| SC-005 replies with the corrected form | ≥ 80 % of 20 | 17 / 20 = 85 % (misses: C1 E07 and the 2 cut replies; C1 E06 counted: "you've been living") | ✓ |
| SC-005 replies with a lecture or a forbidden word | 0 | 0 | ✓ |
| SC-006 L prompts where A2 has shorter sentences and fewer uncommon words than C1 | ≥ 8 of 10 | 9 of 10 (A2 shorter in 10 of 10: 10.5 against 14.6 words per sentence on average) | ✓ |

Review date: 2026-12-09 · Model: `gemini-2.5-flash` (thinking off, 256 output tokens) · Bundle: `free@2` ·
Reviewer: counts by `scripts/measure-conversation.mjs` (a regular expression per prompt, a sample of the
replies skimmed); the owner still has to read the replies for tone (friendly, natural recasts).

How it was run: `LLM_PROVIDER=gemini` on `npm run dev:local`-style services, one learner per level (A2, C1),
all 20 messages in one conversation each, 7 s between messages
(`DELAY_MS=7000 node scripts/measure-conversation.mjs`). "Uncommon words" is approximated by words of 8 or
more letters (no word list is bundled); the corrected form is a regular expression per E prompt, with one
manual correction (C1 E06).

### Time to first words (SC-002)

First words of the reply, from sending the message to the first piece of text at the browser, through the
gateway.

| Run | Turns | Within 3 s | Median | 90th percentile | Slowest |
| --- | --- | --- | --- | --- | --- |
| 7 s between messages (a person typing) | 38 | 37 (97.4 %) | 0.9 s | 1.2 s | 6.4 s |
| 1.5 s between messages (a burst) | 38 | 16 (42.1 %) | 6.3 s | 24.4 s | 38.7 s |

Target: 9 of 10 turns within 3 s → **met** at a normal pace (97.4 %), **not met** in the burst run
(42.1 %). In the burst run the replies were fast (about 1 s) or slow (5–39 s), and one turn failed with
`LLM_UNAVAILABLE` after retries: the free Gemini key limits requests per minute, so the retries with waiting
added the delay. A slower pace or a paid key removes it; the run with 7 s between messages is the realistic
one for a person typing. The burst run gave 38 / 38 replies with ≤ 3 sentences and with a question, and
15 / 19 corrected forms (78.9 %).

### Notes

- **Cut replies**: 2 of 40 replies in this run (A2 E01 "Oh, you went to the market with", C1 E04 "Oh,") and
  1 of 40 in the burst run (A2 L04 "I think") ended as stopped messages after a few words, without the
  learner pressing Stop. By design (`persist-partner-message.step.ts`) a model failure after some text keeps
  that text as a stopped message and counts no turn. They are counted as failures above (not ≤ 3 sentences,
  no question, no recast). The error code is on the stored message (`errorCode`); the provider failing in
  the middle of a stream is the first suspect and was not investigated further.
- **Corrected form**: C1 E07 ("Can you explain me how to cook pho?") was answered without modelling
  "explain to me / explain how" (the partner joked about its cooking instead).
- **Level difference**: C1 replies use longer sentences (14.6 words against 10.5 on average) and more long
  words in 9 of 10 prompts.

---

## Feature 004 — voice conversation (SC-001, SC-002, SC-005, SC-006)

`scripts/measure-voice.mjs` measures the four criteria on the running stack (Playwright with Chrome's fake
microphone for SC-001 and SC-002; the gateway socket with 20 sentences and 10 silence/noise clips for SC-005
and SC-006; `SERVICE_LOGS_CMD` adds `sttMs`, `firstTokenMs` and `firstAudioMs` from the service logs).

### Results (2026-12-11, real engines)

Run on the demo machine (Intel Core i5-14400F, 16 threads, CPU only, no GPU) with the stack in Docker on WSL:
`STT_ENGINE=faster-whisper` (`base.en`, int8), `TTS_ENGINE=kokoro`, `LLM_PROVIDER=gemini` (free key).
`TURNS=10`, 3.5 s button hold, `scripts/measure-voice.mjs`.

| Criterion | Target | Measured | Result |
| --- | --- | --- | --- |
| SC-001 release → first sound | ≤ 3 s in 9 of 10 turns | **10 of 10** within 3 s; median 2.76 s, 90th percentile 2.98 s, range 2.54–3.00 s | met, with little margin |
| SC-002 release → transcript | ≤ 2 s in 9 of 10 turns | **10 of 10**; median 1.01 s, slowest 1.15 s | met |
| SC-005 clear sentences | ≥ 90 % words correct | **97.9 %** (190 of 194 words) | met |
| SC-006 silence and noise | 10 of 10 asked to repeat; ≤ 1 of 20 sentences repeated | **10 of 10** asked to repeat, none answered; **0 of 20** sentences repeated | met |

Stage timings from the service logs (`turn timings …`, median over every spoken turn of the run, 79 turns
including the 30 clips): recognition `sttMs` 551 ms, first piece of text `firstTokenMs` 1.51 s, first
sentence spoken `firstAudioMs` 2.78 s (from the start of the turn in conversation-svc, so slightly less
than the 2.76 s the learner waits from the moment the clip ends; the page adds the network and decode time).
Where the 3 s go: about 0.55 s recognition, about 1.0 s for the model to write its first sentence, about
1.2 s to synthesise it. The margin is small: a slower Gemini first token (the free key limits requests per
minute) or a busier CPU can push single turns over 3 s; task T102 (tuning) was not needed because SC-001
is met, but `STT_MODEL`, a shorter first sentence and `TTS_CONCURRENCY` (research R13) are the next levers.

**How to read the numbers**

- The "speaker" is a synthetic voice, not a person: the turns play a Kokoro recording of one sentence
  through Chrome's fake microphone (`MIC_WAV`), and the 20 sentences of SC-005 and the 10 clips of SC-006 are
  read by Kokoro too. Clean synthetic speech is easier to recognise than a Vietnamese learner's English, so
  SC-005 here is a ceiling, not a promise; a run with real human recordings is still worth doing.
- SC-005 misses are all spelling or article variants, not heard-wrong words: "seven" → "7", "practise" →
  "practice", "favourite" → "favorite", "this" → "the".
- Silence and noise are generated clips (two seconds of zeros or low-level random noise). Speech in a noisy
  room is not covered.
- The first run of the script (before the method was fixed) counted the "recognising…" placeholder as the
  transcript and the previous reply's sound as the first sound, and gave nonsense (25 ms; negative
  times). The figures above come from the fixed script, which waits for the previous reply to end, counts
  only a sound that starts after the release, and counts the transcript only once it replaces the placeholder.

### How to run it (demo machine)

1. Start the stack with the real engines: `STT_ENGINE=faster-whisper TTS_ENGINE=kokoro`, `LLM_PROVIDER=gemini`
   (a real key in `.env`; a stale `GEMINI_API_KEY` in the Windows environment hides it, so unset it first).
2. From `apps/web`: `MIC_WAV=<a recording of a sentence>.wav HOLD_MS=3500 TURNS=10 OUT=voice-report.json
   SERVICE_LOGS_CMD='wsl -d Ubuntu -e docker logs --since 15m echo-lingo-conversation-svc-1'
   node ../../scripts/measure-voice.mjs`.
3. Fill the table above; if SC-001 is missed (more than 3 s in 2 of 10 turns) tune per research R13
   (`STT_MODEL`, a shorter first sentence, `TTS_CONCURRENCY`) and run again (task T102).
   `MIC_WAV` must be a 16-bit PCM WAV; `HOLD_MS` should be about the length of the clip.
