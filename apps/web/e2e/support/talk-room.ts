import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** The room ignores Enter while it connects or a reply runs; "Gửi" is enabled only when it will send. */
export async function pressEnterToSend(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Gửi', exact: true })).toBeEnabled();
  await page.getByLabel('Tin nhắn của bạn').press('Enter');
}

/** Holds the speak button down. The room ignores the press while it connects. */
export async function pressSpeak(page: Page): Promise<void> {
  const speak = page.getByRole('button', { name: 'Giữ để nói' });
  await expect(speak).toBeEnabled();
  const box = await speak.boundingBox();
  if (!box) throw new Error('no speak button');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
}
