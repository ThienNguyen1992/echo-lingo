import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';

/** An HttpClient that answers from a script and remembers what it was asked. */
export class ScriptedHttpClient implements HttpClient {
  readonly requests: HttpRequest[] = [];

  constructor(
    private readonly answers: Array<Response | Error | ((request: HttpRequest) => Response)>,
  ) {}

  async send(request: HttpRequest): Promise<Response> {
    this.requests.push(request);
    const answer = this.answers.shift();
    if (answer === undefined) throw new Error('no scripted answer left');
    if (answer instanceof Error) throw answer;
    return typeof answer === 'function' ? answer(request) : answer;
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
