const secretPattern = /(authorization|token|secret|sdp|audio|transcript|sourceText|translatedText)/i;

export function safeMetadata(input: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(input).filter(([key]) => !secretPattern.test(key)));
}

export function logEvent(name: string, metadata: Record<string, unknown> = {}) {
  console.info(JSON.stringify({ name, at: new Date().toISOString(), ...safeMetadata(metadata) }));
}

export function logError(name: string, metadata: Record<string, unknown> = {}) {
  console.error(JSON.stringify({ name, at: new Date().toISOString(), ...safeMetadata(metadata) }));
}
