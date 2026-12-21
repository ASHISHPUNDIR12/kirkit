export function googleReturnUri(appUrl: string, expoGoHost?: string, linkingUri?: string): string {
  if (expoGoHost && !/^exps?:\/\//.test(appUrl)) {
    // Expo Go must be reopened at the dev server before routing to the callback.
    const scheme = linkingUri?.startsWith('exps://') ? 'exps' : 'exp';
    return `${scheme}://${expoGoHost.replace(/\/$/, '')}/--/auth-callback`;
  }
  return appUrl === 'gully-cricket://auth-callback' ? 'gully-cricket:///auth-callback' : appUrl;
}
