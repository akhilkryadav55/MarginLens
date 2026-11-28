export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string);
}

export function assertProductionConfig(): void;
export function securityHeaders(): Record<string, string>;
export function clientAddress(request: { headers: Record<string, string | string[] | undefined>; socket: { remoteAddress?: string } }): string;
export function consumeRateLimit(key: string, limit: number, windowMs: number): number;
export function isSameOrigin(request: { headers: Record<string, string | string[] | undefined> }): boolean;
export function requireSameOrigin(request: { headers: Record<string, string | string[] | undefined> }): void;
export function readJson(request: AsyncIterable<Uint8Array> & { headers: Record<string, string | string[] | undefined> }, limit?: number): Promise<unknown>;
export function newRequestId(): string;
