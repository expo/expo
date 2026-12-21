// A `__expo_device_*` param that `withDeviceLoginParamsAsync` appends to a launch URL. Its value is
// URL-encoded, so the match ends at the next param, whitespace, or the quote of a shell argument.
const DEVICE_LOGIN_PARAM = /&__expo_device_\w+=[^&\s'"]*/g;

/**
 * Removes the `__expo_device_*` params from text that may contain a launch URL, such as a logged
 * command or an error message. The params contain an approved device code.
 */
export function redactDeviceLoginParams(text: string): string {
  return text.replace(DEVICE_LOGIN_PARAM, '');
}

/** Removes the `__expo_device_*` params from the message, stack and process output of an error. */
export function redactDeviceLoginParamsFromError<T>(error: T): T {
  if (!error || typeof error !== 'object') {
    return error;
  }
  const fields = error as Record<string, unknown>;
  for (const key of ['message', 'stack', 'stdout', 'stderr']) {
    if (typeof fields[key] === 'string') {
      fields[key] = redactDeviceLoginParams(fields[key]);
    }
  }
  if (Array.isArray(fields.output)) {
    fields.output = fields.output.map((value) =>
      typeof value === 'string' ? redactDeviceLoginParams(value) : value
    );
  }
  return error;
}
