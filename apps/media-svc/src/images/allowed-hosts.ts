import { IMAGE_HOSTS } from '@echo-lingo/contracts';

/**
 * Only an https address on one of the two photo hosts may be fetched for the model (research
 * R5.3): the saved address is data, never a trusted destination. A user name, a port or another
 * scheme is refused, so `https://images.unsplash.com@evil.example/` and `http://…` fail.
 */
export function isAllowedImageUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.username === '' &&
    url.password === '' &&
    url.port === '' &&
    (IMAGE_HOSTS as readonly string[]).includes(url.hostname)
  );
}
