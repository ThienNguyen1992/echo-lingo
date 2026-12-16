#!/usr/bin/env node
// Feature 006 on the running stack (T060): an offer → agreement → cards → reload → one follow-up
// → a second conversation on the same topic that makes no new search.
// Needs the gateway (GATEWAY_URL, default http://localhost:4000), the fake model (LLM_PROVIDER=fake:
// a "show me a video about pho" is offered and "yes" agrees) and the fake searcher (no
// YOUTUBE_API_KEY). The usage figures are read from media-svc itself (MEDIA_SVC_URL, default
// http://localhost:4003) because the gateway does not forward `/api/media/videos/*` (it answers 404).
//   node scripts/smoke-videos.mjs
//   docker run --rm --network echo-lingo-backend -v "$PWD:/repo" -w /repo \
//     -e GATEWAY_URL=http://api-gateway:4000 -e MEDIA_SVC_URL=http://media-svc:4003 \
//     node:24-trixie-slim node scripts/smoke-videos.mjs
import {
  api,
  connect,
  registerLearner,
  sendTurn,
  sendWatched,
  startSession,
} from './corrections-stack.mjs';

const MEDIA = process.env.MEDIA_SVC_URL ?? 'http://localhost:4003';

let failures = 0;
function check(ok, label, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures += 1;
}

async function usage() {
  const res = await fetch(new URL('/videos/usage', MEDIA));
  const figures = await res.json().catch(() => ({}));
  if (typeof figures.searches !== 'number') {
    throw new Error(`media-svc usage answered ${res.status} without figures`);
  }
  return figures;
}

/** A topic nobody searched before, so a repeated run of the script does not hit an old cache entry. */
const TOPIC = `how ${Math.random().toString(36).slice(2, 8)} noodles are made`;
const WISH = `Can you show me a video about ${TOPIC}?`;

const { token } = await registerLearner({ prefix: 'smoke-videos', cefrLevel: 'B1' });
const before = await usage();

// 1. The wish gets an offer (a question and a stored `videoOffer`), and no video yet.
const session = await startSession(token);
const socket = await connect(token, session.id);
const offer = await sendTurn(socket, session.id, WISH);
check(offer.ok, 'the wish gets a reply', offer.errorCode ?? '');
check(
  offer.message?.videoOffer === TOPIC,
  'the reply holds a stored offer for the topic',
  `${offer.message?.videoOffer}`,
);
check(offer.videos.length === 0, 'no card before the learner agrees', `${offer.videos.length}`);
check((await usage()).searches === before.searches, 'the offer made no search');

// 2. "Yes" gets one to three cards, built from the search.
const agreed = await sendTurn(socket, session.id, 'Yes, please.');
check(agreed.ok, 'the agreement gets a reply', agreed.errorCode ?? '');
check(
  agreed.videos.length >= 1 && agreed.videos.length <= 3,
  'one to three cards',
  `${agreed.videos.length}`,
);
const card = agreed.videos[0];
check(
  Boolean(card?.id && card?.videoId && card?.title && card?.channel),
  'the card has its fields',
);
check(card?.followedUp === false, 'the card has no follow-up yet');
const afterFirst = await usage();
check(
  afterFirst.searches === before.searches + 1,
  'one search was made',
  `${afterFirst.searches - before.searches}`,
);

// 3. Reload: the cards are still under the partner message.
const detail = await api('GET', `/api/sessions/${session.id}`, token);
const withCards = (detail.json?.messages ?? []).find((m) => (m.videos?.length ?? 0) > 0);
check(
  withCards?.videos?.length === agreed.videos.length,
  'after a reload the cards are still under the message',
);

// 4. Watching: one follow-up question, then the card is marked and a second try is refused.
const followUp = await sendWatched(socket, session.id, withCards?.id, card?.videoId);
check(
  followUp.ok && followUp.message?.content?.length > 0,
  'a follow-up question follows',
  followUp.errorCode ?? '',
);
check(followUp.videos.length === 0, 'the follow-up shows no new cards');
const again = await sendWatched(socket, session.id, withCards?.id, card?.videoId);
check(
  !again.ok || (again.message?.content ?? '') === '',
  'a second follow-up for the same card is not made',
);
const marked = await api('GET', `/api/sessions/${session.id}`, token);
const markedCard = (marked.json?.messages ?? [])
  .flatMap((m) => m.videos ?? [])
  .find((c) => c.id === card?.id);
check(markedCard?.followedUp === true, 'the card is marked as followed up');
socket.disconnect();

// 5. The gateway does not let the browser reach the search or the follow-up route.
const direct = await api('GET', '/api/media/videos/usage', token);
check(
  direct.status === 404,
  'the gateway answers 404 to /api/media/videos/usage',
  `${direct.status}`,
);
const route = await api('POST', `/api/sessions/${session.id}/video-follow-ups`, token, {});
check(route.status === 404, 'the gateway answers 404 to the follow-up route', `${route.status}`);

// 6. A second conversation, the same topic: cards again, and no new search.
const second = await startSession(token);
const socket2 = await connect(token, second.id);
const offer2 = await sendTurn(socket2, second.id, WISH);
check(offer2.message?.videoOffer === TOPIC, 'the second conversation offers the same topic');
const agreed2 = await sendTurn(socket2, second.id, 'Yes, please.');
check(
  agreed2.videos.length >= 1,
  'the second conversation gets cards too',
  `${agreed2.videos.length}`,
);
const afterSecond = await usage();
check(
  afterSecond.searches === afterFirst.searches,
  'no new search for a topic searched an hour ago',
  `${afterSecond.searches - afterFirst.searches}`,
);
check(
  afterSecond.cacheHits > afterFirst.cacheHits,
  'the cache served it',
  `${afterSecond.cacheHits}`,
);
socket2.disconnect();

// 7. An ordinary sentence starts nothing.
const third = await startSession(token);
const socket3 = await connect(token, third.id);
const plain = await sendTurn(socket3, third.id, 'I like pho.');
check(
  plain.ok && plain.message?.videoOffer === null && plain.videos.length === 0,
  'an ordinary sentence gets no offer and no card',
);
check((await usage()).searches === afterSecond.searches, 'and makes no search');
socket3.disconnect();

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('all checks passed');
