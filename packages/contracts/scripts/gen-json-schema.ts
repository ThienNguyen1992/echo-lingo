// T098 (research R9): export the zod contracts as JSON Schema (draft 2020-12) into schemas/, so
// Python (and anyone else) can validate the same shapes. Output is build output (git-ignored).
//   npm run gen:schemas --workspace=@echo-lingo/contracts   (or: npm run contracts:gen)
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { z } from 'zod';

import {
  AggregatedHealth,
  AnyEventEnvelope,
  ErrorResponse,
  EVENT_TYPES,
  eventSchema,
  ServiceHealth,
} from '../src/index.js';

const OUT = join(import.meta.dirname, '..', 'schemas');

function write(file: string, schema: z.ZodType, title: string): void {
  const path = join(OUT, file);
  mkdirSync(dirname(path), { recursive: true });
  const json = { title, ...z.toJSONSchema(schema, { target: 'draft-2020-12' }) };
  writeFileSync(path, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`  schemas/${file}`);
}

rmSync(OUT, { recursive: true, force: true });
console.log('JSON Schemas:');
write('error-response.json', ErrorResponse, 'ErrorResponse');
write('service-health.json', ServiceHealth, 'ServiceHealth');
write('aggregated-health.json', AggregatedHealth, 'AggregatedHealth');
write('event-envelope.json', AnyEventEnvelope, 'EventEnvelope');
for (const type of EVENT_TYPES) write(`events/${type}.json`, eventSchema(type), `Event ${type}`);
