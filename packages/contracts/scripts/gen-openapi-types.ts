// T100 (SD-11): TypeScript types for the Python services' HTTP APIs, generated from their
// OpenAPI documents with openapi-typescript into generated/ (committed, so Node code can use
// them without Python). The documents are read from the FastAPI apps directly — no server runs.
//   npm run gen:openapi --workspace=@echo-lingo/contracts   (or: npm run contracts:gen)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import openapiTS, { astToString } from 'openapi-typescript';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const OUT = join(import.meta.dirname, '..', 'generated');

const SERVICES = [
  {
    name: 'speech-svc',
    code: 'from speech_svc.main import create_app; from speech_svc.settings import SpeechSettings as S; app = create_app(S())',
  },
  {
    name: 'pronunciation-svc',
    // Settings are only needed to build the app; nothing connects while exporting the schema.
    code: "from pronunciation_svc.main import create_app; from pronunciation_svc.settings import PronunciationSettings as S; app = create_app(S(RABBITMQ_URL='amqp://openapi:export@localhost:5672'))",
  },
];

function python(): string {
  const candidates = [
    join(ROOT, '.venv', 'Scripts', 'python.exe'),
    join(ROOT, '.venv', 'bin', 'python'),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) throw new Error('No .venv found: run `uv sync --all-packages --all-extras` first');
  return found;
}

mkdirSync(OUT, { recursive: true });
console.log('OpenAPI types:');
for (const { name, code } of SERVICES) {
  const json = execFileSync(
    python(),
    ['-c', `import json; ${code}; print(json.dumps(app.openapi()))`],
    {
      cwd: ROOT,
      encoding: 'utf8',
    },
  );
  const ast = await openapiTS(JSON.parse(json) as Parameters<typeof openapiTS>[0]);
  const header = `// Generated from the OpenAPI document of ${name} by scripts/gen-openapi-types.ts. Do not edit.\n\n`;
  writeFileSync(join(OUT, `${name}.ts`), header + astToString(ast));
  console.log(`  generated/${name}.ts`);
}
