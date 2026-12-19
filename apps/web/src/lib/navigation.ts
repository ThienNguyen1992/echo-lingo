/** Screens of the web client (SD-25) with their Vietnamese labels. */
export interface NavItem {
  href: string;
  label: string;
}

/** Main sidebar: screens a signed-in learner uses. */
export const SIDEBAR_ITEMS: readonly NavItem[] = [
  { href: '/dashboard', label: 'Tổng quan' },
  { href: '/talk', label: 'Luyện nói' },
  { href: '/topics', label: 'Chủ đề' },
  { href: '/pronunciation', label: 'Phát âm' },
  { href: '/review', label: 'Ôn tập' },
  { href: '/history', label: 'Lịch sử' },
  { href: '/settings', label: 'Cài đặt' },
  { href: '/status', label: 'Trạng thái hệ thống' },
];

/**
 * Pages of the public site (landing, sign in, sign up, Google callback): full width, no sidebar.
 * Everything else is the learner area with the sidebar.
 */
const PUBLIC_PATHS = ['/', '/login', '/register', '/auth/callback'];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some(
    (path) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`)),
  );
}
