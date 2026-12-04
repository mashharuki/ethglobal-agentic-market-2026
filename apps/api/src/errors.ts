// Logging that cannot leak (FR-025, constitution IV): only the error class name, a status and a
// request id are written. Messages, stacks, headers, bodies, signatures and keys never are.

export interface SafeErrorLog {
  level: "error";
  name: string;
  requestId: string;
  method: string;
  path: string;
}

export function describeError(error: unknown, request: Request, requestId: string): SafeErrorLog {
  return {
    level: "error",
    name: error instanceof Error ? error.name : "UnknownError",
    requestId,
    method: request.method,
    path: new URL(request.url).pathname,
  };
}
