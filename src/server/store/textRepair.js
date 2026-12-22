function looksLikeMojibake(value) {
  return /[ÃƒÃ„Ã†ÃÃ¡ÂºÃ¡Â»]/.test(value);
}

export function repairMojibake(value) {
  if (typeof value !== 'string' || !looksLikeMojibake(value)) {
    return value;
  }

  try {
    const bytes = Uint8Array.from([...value].map((character) => character.charCodeAt(0) & 0xff));
    const repaired = new TextDecoder('utf-8').decode(bytes);
    return repaired.includes('\uFFFD') ? value : repaired;
  } catch {
    return value;
  }
}

export function repairMojibakeDeep(value) {
  if (typeof value === 'string') {
    return repairMojibake(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => repairMojibakeDeep(item));
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, repairMojibakeDeep(item)]));
  }

  return value;
}
