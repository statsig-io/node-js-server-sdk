/** Remove the configured server key from SDK-generated errors and diagnostic values. */
export function redactText(value: string, sdkKey?: string | null): string {
  let result = value;
  if (sdkKey) {
    let encoded = sdkKey;
    try {
      encoded = encodeURIComponent(sdkKey);
    } catch {
      // The literal key must still be redacted if it contains invalid Unicode.
    }
    for (const key of [sdkKey, encoded, encoded.replace(/%20/g, '+')]) {
      if (key) {
        result = result.split(key).join('[REDACTED]');
        if (key.includes('%')) {
          const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          result = result.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
        }
      }
    }
  }
  return result.replace(
    /(\/download_config_specs\/)[^/?\s"']+/gi,
    (match, prefix: string) =>
      `${prefix}[REDACTED]${match.endsWith('.json') ? '.json' : ''}`,
  );
}
