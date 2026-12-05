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
  { href: '/history', label: 'Lịch sử' },
  { href: '/settings', label: 'Cài đặt' },
  { href: '/status', label: 'Trạng thái hệ thống' },
];

/** Header links for visitors who are not signed in yet. */
export const ACCOUNT_ITEMS: readonly NavItem[] = [
  { href: '/login', label: 'Đăng nhập' },
  { href: '/register', label: 'Đăng ký' },
];
