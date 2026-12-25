#!/usr/bin/env node
// Feature 012 on the running stack (T063): one turn in each correction mode → the cards counted →
// the saved list read back (a mistake without a card is there too) → dismiss one → switch of mode
// in the middle of a session applies to the next message.
// Needs the gateway (GATEWAY_URL, default http://localhost:4000) and the fake model
// (LLM_PROVIDER=fake: it answers a small table of known sentences, so the cards are the same each time).
//   node scripts/smoke-corrections.mjs
//   docker run --rm --network echo-lingo-backend -v "$PWD:/repo" -w /repo \
//     -e GATEWAY_URL=http://api-gateway:4000 node:24-trixie-slim node scripts/smoke-corrections.mjs
import {
  api,
  connect,
  registerLearner,
  sendTurn,
  setProfile,
  startSession,
} from './corrections-stack.mjs';

let failures = 0;
function check(ok, label, extra = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures += 1;
}

const ONE_MISTAKE = 'Yesterday I go to the supermarket.'; // changes the meaning
const TWO_MISTAKES = 'Yesterday I go to the shop and buy a apple.';
const FLUENT_MISTAKE = "She don't like coffee."; // small slip, no meaning change

const { token } = await registerLearner({ prefix: 'smoke-corrections', cefrLevel: 'B1' });
const me = await api('GET', '/api/users/me', token);
check(me.json?.profile?.correctionMode === 'balanced', 'a new learner is in Balanced by default');

const session = await startSession(token);
const socket = await connect(token, session.id);
const turn = (text) => sendTurn(socket, session.id, text);

// Balanced: a mistake that changes the meaning gets one card.
const balanced = await turn(ONE_MISTAKE);
check(balanced.ok, 'Balanced: the reply completes', balanced.errorCode ?? '');
check(
  balanced.cards.length === 1,
  'Balanced: one card for a mistake that changes the meaning',
  `${balanced.cards.length}`,
);
const card = balanced.cards[0];
check(
  Boolean(card?.said && card?.corrected && card?.natural && card?.explanationVi),
  'the card has all four lines',
);
check(
  /[ăâđêôơưáàảãạéèẻẽẹíìỉĩịóòỏõọúùủũụýỳỷỹỵ]/i.test(card?.explanationVi ?? ''),
  'the explanation is Vietnamese with diacritics',
);

// A correct message gets no card.
const fine = await turn('I like football.');
check(fine.ok && fine.cards.length === 0, 'a correct message gets no card', `${fine.cards.length}`);

// Switch in the middle of the session: the next message follows the new mode.
await setProfile(token, { correctionMode: 'fluency_first' });
const fluent = await turn(FLUENT_MISTAKE);
check(
  fluent.ok && fluent.cards.length === 0,
  'Fluency First: the very next message gets no card',
  `${fluent.cards.length}`,
);
await setProfile(token, { correctionMode: 'accuracy_first' });
const accurate = await turn(TWO_MISTAKES);
check(
  accurate.cards.length === 2,
  'Accuracy First: a card for each of two mistakes',
  `${accurate.cards.length}`,
);
check(
  accurate.cardsMs !== null && accurate.doneMs !== null && accurate.cardsMs <= accurate.doneMs,
  'the cards come before the end of the reply',
);
socket.disconnect();

// The saved list: every mistake, also the one without a card.
const list = await api('GET', `/api/sessions/${session.id}/mistakes`, token);
const mistakes = list.json?.mistakes ?? [];
check(list.status === 200, 'GET mistakes → 200', `${list.status}`);
check(mistakes.length === 4, 'four mistakes saved in three modes', `${mistakes.length}`);
check(
  mistakes.filter((m) => m.cardShown).length === 3,
  'three of them had a card, one (Fluency First) had none',
);
check(
  mistakes.some((m) => m.mode === 'fluency_first' && !m.cardShown),
  'the Fluency First mistake is saved with its mode and no card',
);
check(
  mistakes.every((m) => ['grammar', 'wording', 'pronunciation'].includes(m.kind)),
  'every mistake has a kind',
);

// Dismiss one: 204, and the list marks it.
const target = mistakes[0];
const dismissed = await api(
  'POST',
  `/api/sessions/${session.id}/mistakes/${target?.id}/dismiss`,
  token,
);
check(dismissed.status === 204, 'dismiss → 204', `${dismissed.status}`);
const again = await api('GET', `/api/sessions/${session.id}/mistakes`, token);
check(
  again.json?.mistakes?.find((m) => m.id === target?.id)?.dismissed === true,
  'the dismissed mistake is marked in the list',
);
check(again.json?.mistakes?.length === 4, 'dismissing keeps it saved');

// Not someone else's: another learner gets 404 for this session.
const other = await registerLearner({ prefix: 'smoke-corrections-other' });
const foreign = await api('GET', `/api/sessions/${session.id}/mistakes`, other.token);
check(foreign.status === 404, 'another learner cannot read the list → 404', `${foreign.status}`);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('corrections smoke test passed');
