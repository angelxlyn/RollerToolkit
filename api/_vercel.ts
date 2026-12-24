import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * The request and response types of Vercel's Node.js functions. Vercel runs api/ with its own built-in
 * runtime, so the @vercel/node package (which only gave us these types) isn't installed. The leading
 * underscore keeps Vercel from deploying this file as an endpoint of its own.
 */
export interface VercelRequest extends IncomingMessage {
  query: Partial<Record<string, string | string[]>>
  cookies: Partial<Record<string, string>>
  body: any
}

export interface VercelResponse extends ServerResponse {
  send(body: unknown): VercelResponse
  json(body: unknown): VercelResponse
  status(statusCode: number): VercelResponse
  redirect(statusOrUrl: string | number, url?: string): VercelResponse
}
