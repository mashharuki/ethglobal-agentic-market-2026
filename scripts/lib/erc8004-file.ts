// The ERC-8004 registration file (the JSON behind `tokenURI`) and its `data:` URI form. The file
// is rebuilt from the current one so fields this repo does not know about are kept.

interface Service {
  name: string;
  endpoint: string;
  [key: string]: unknown;
}
interface Registration {
  agentId: number | string;
  agentRegistry: string;
  [key: string]: unknown;
}
export interface RegistrationFile {
  services?: Service[];
  registrations?: Registration[];
  [key: string]: unknown;
}

export function buildRegistrationFile(
  current: RegistrationFile,
  input: {
    ensName: string;
    /** Left as it is when omitted (no public URL yet). */
    mcpEndpoint?: string;
    agentId: number;
    registry: string;
    chainId: number;
  },
): RegistrationFile {
  const services = [...(current.services ?? [])];
  const upsert = (name: string, endpoint: string) => {
    const at = services.findIndex((s) => s.name === name);
    if (at === -1) services.push({ name, endpoint });
    else services[at] = { ...services[at], name, endpoint };
  };
  if (input.mcpEndpoint !== undefined) upsert("MCP", input.mcpEndpoint);
  upsert("ENS", input.ensName);

  const agentRegistry = `eip155:${input.chainId}:${input.registry}`;
  const registrations = [...(current.registrations ?? [])];
  const known = registrations.some(
    (r) =>
      String(r.agentId) === String(input.agentId) &&
      r.agentRegistry.toLowerCase() === agentRegistry.toLowerCase(),
  );
  if (!known) registrations.push({ agentId: input.agentId, agentRegistry });
  return { ...current, services, registrations };
}

const PREFIX = "data:application/json;base64,";

export function toDataUri(file: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(file));
  return PREFIX + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
}

export function decodeDataUri(uri: string): RegistrationFile {
  if (!uri.startsWith(PREFIX)) throw new Error("not a base64 JSON data URI");
  const bytes = Uint8Array.from(atob(uri.slice(PREFIX.length)), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes)) as RegistrationFile;
}
