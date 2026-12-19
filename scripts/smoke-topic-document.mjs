// Feature 013 smoke test (T014): verifies multipart draft creation from a TXT document through
// the gateway with the fake model, checks 415 unsupported and 422 unreadable without burning the
// daily limit, saves cleanly without the `document` field, and checks cross-learner 404 privacy.
import { GATEWAY, api, registerLearner } from './corrections-stack.mjs';

const ORIGIN = process.env.WEB_ORIGIN ?? 'http://localhost:3000';

function check(ok, message) {
  if (!ok) throw new Error(`Topic-document smoke failed: ${message}`);
  console.log(`PASS: ${message}`);
}

async function postDocumentDraft(token, { request, level, bytes, fileName, mimeType }) {
  const form = new FormData();
  form.append('request', request);
  form.append('level', level);
  form.append('document', new Blob([bytes], { type: mimeType }), fileName);

  const res = await fetch(new URL('/api/topics/drafts/from-document', GATEWAY), {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: form,
  });
  return { status: res.status, json: await res.json().catch(() => undefined) };
}

async function verifyInvalidUploadsKeepQuota(token) {
  const exeBytes = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0xff, 0xfe]);
  const badType = await postDocumentDraft(token, {
    request: 'Data analyst interview prep',
    level: 'B1',
    bytes: exeBytes,
    fileName: 'disguised.pdf',
    mimeType: 'application/pdf',
  });
  const badCode = badType.json ? badType.json.code : null;
  check(badType.status === 415 && badCode === 'DOCUMENT_UNSUPPORTED', 'exe as .pdf returns 415');

  const emptyTxt = await postDocumentDraft(token, {
    request: 'Data analyst interview prep',
    level: 'B1',
    bytes: new Uint8Array([]),
    fileName: 'empty.txt',
    mimeType: 'text/plain',
  });
  const emptyCode = emptyTxt.json ? emptyTxt.json.code : null;
  check(emptyTxt.status === 422 && emptyCode === 'DOCUMENT_UNREADABLE', 'empty txt returns 422');
}

async function createAndSaveFromTxt(ownerToken) {
  const unauth = await postDocumentDraft(undefined, {
    request: 'Data analyst interview prep',
    level: 'B1',
    bytes: Buffer.from('SQL pipeline project notes', 'utf8'),
    fileName: 'cv.txt',
    mimeType: 'text/plain',
  });
  check(unauth.status === 401, `unauthenticated call returns 401 (got ${unauth.status})`);

  const okDraft = await postDocumentDraft(ownerToken, {
    request: 'Data analyst interview prep',
    level: 'B1',
    bytes: Buffer.from('Built an ETL SQL pipeline tracking daily cohorts.', 'utf8'),
    fileName: 'cv-notes.txt',
    mimeType: 'text/plain',
  });
  const docNote = okDraft.json ? okDraft.json.document : null;
  check(
    okDraft.status === 200 && Boolean(docNote && docNote.fileName === 'cv-notes.txt'),
    'valid TXT draft succeeds after prior 415/422 failures',
  );

  const { document: dropped, ...saveBody } = okDraft.json;
  void dropped;
  const saved = await api('POST', '/api/topics', ownerToken, saveBody);
  const savedId = saved.json ? saved.json.id : null;
  check(
    saved.status === 201 && typeof savedId === 'string',
    'POST /api/topics saves without document field',
  );
  return savedId;
}

async function main() {
  const { token: ownerToken } = await registerLearner({ prefix: 'smoke-doc' });
  const { token: otherToken } = await registerLearner({ prefix: 'smoke-doc-other' });

  await verifyInvalidUploadsKeepQuota(ownerToken);
  const savedId = await createAndSaveFromTxt(ownerToken);

  const foreignRead = await api('GET', `/api/topics/${savedId}`, otherToken);
  check(
    foreignRead.status === 404,
    `other learner cannot view saved topic (${foreignRead.status})`,
  );
  console.log('Topic-document smoke test passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
