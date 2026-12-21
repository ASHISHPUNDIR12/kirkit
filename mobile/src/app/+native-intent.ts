export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  // Normalize both installed-app URL formats and Expo Go's development URL.
  // Preserve the one-time Google proof or cancellation parameter for the callback screen.
  const callback = /^(?:gully-cricket:\/{2,3}|exps?:\/\/[^/?#]+\/--\/|\/?)auth-callback\/?(\?[^#]*)?$/.exec(path);
  return callback ? `/auth-callback${callback[1] ?? ''}` : path;
}
