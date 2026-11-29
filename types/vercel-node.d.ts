// Type-check-only stand-in for `@vercel/node` (not installed locally; Vercel provides it at deploy).
// Mirrors the subset of the real VercelRequest/VercelResponse types that api/*.ts uses.
// Lives outside api/ so Vercel never mistakes it for a serverless function.
declare module '@vercel/node' {
  import type { IncomingMessage, ServerResponse } from 'node:http';

  export interface VercelRequest extends IncomingMessage {
    query: { [key: string]: string | string[] };
    cookies: { [key: string]: string };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    body: any;
  }

  export interface VercelResponse extends ServerResponse {
    send: (body: unknown) => VercelResponse;
    json: (jsonBody: unknown) => VercelResponse;
    status: (statusCode: number) => VercelResponse;
    redirect: (statusOrUrl: string | number, url?: string) => VercelResponse;
  }
}
