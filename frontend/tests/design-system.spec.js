import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { languages, messages } from '../src/design-system/messages.js';

const locales = ['ar', 'en', 'tr'];
async function setLocale(page, locale) {
  await page.locator('#language').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
}

for (const locale of locales) {
  for (const width of [320, 390, 768, 1440]) {
    test(`${locale} at ${width}px has readable, responsive layout`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto('/design-system');
      await setLocale(page, locale);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(messages[locale].titleA);
      await expect(page.getByRole('heading', { name: messages[locale].motionHeading })).toBeVisible();
      await expect(page.getByRole('button', { name: messages[locale].primary })).toBeVisible();
      const dimensions = await page.evaluate(() => {
        const root = document.documentElement;
        return { viewport: root.clientWidth, document: root.scrollWidth };
      });
      expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
      expect(errors).toEqual([]);
    });
  }
}

test('every locale has the same message keys and a supported direction', () => {
  const keys = Object.keys(messages.ar).sort();
  for (const language of languages) {
    expect(Object.keys(messages[language.value]).sort()).toEqual(keys);
    expect(messages[language.value].days).toHaveLength(7);
    expect(messages[language.value].swatches).toHaveLength(5);
  }
});

test('language and reduced-motion choice survive reload', async ({ page }) => {
  await page.goto('/design-system');
  await setLocale(page, 'tr');
  await page.getByRole('switch', { name: messages.tr.motionLabel }).check();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await expect(page.getByRole('switch')).toBeChecked();
  await page.getByRole('switch').uncheck();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
});

test('system reduced-motion preference cannot be overridden by the preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/design-system');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await expect(page.getByRole('switch')).toBeDisabled();
  await expect(page.getByRole('switch')).toBeChecked();
  await expect(page.locator('.hero h1')).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: messages.ar.replay }).click();
  await expect(page.locator('.dashboard-mock')).toHaveCSS('opacity', '1');
});

test('keyboard dialog opens, dismisses with Escape and restores focus', async ({ page }) => {
  await page.goto('/design-system');
  await setLocale(page, 'en');
  const trigger = page.getByRole('button', { name: messages.en.secondary, exact: true });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: messages.en.modalTitle });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', { name: messages.en.confirm }).click();
  await expect(dialog).not.toBeVisible();
});

test('field validation, simulated save, cancellation and notification work', async ({ page }) => {
  await page.goto('/design-system');
  await setLocale(page, 'en');
  await page.getByRole('button', { name: messages.en.validate }).click();
  const field = page.getByLabel(messages.en.name);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toHaveText(messages.en.required);
  await field.fill('Olive');
  await expect(field).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: messages.en.validate }).click();
  await expect(page.locator('.toast')).toContainText(messages.en.valid);
  await page.getByRole('button', { name: messages.en.primary }).click();
  await expect(page.getByRole('button', { name: messages.en.saving })).toBeDisabled();
  await expect(page.locator('.toast')).toContainText(messages.en.savedMessage);
  await page.getByRole('button', { name: messages.en.primary }).click();
  await page.getByRole('button', { name: messages.en.ghost }).click();
  await expect(page.locator('.toast')).toContainText(messages.en.canceled);
  await expect(page.getByRole('button', { name: messages.en.primary })).toBeEnabled();
  await page.getByRole('button', { name: messages.en.dismiss }).click();
  await expect(page.locator('.toast')).toHaveCount(0);
});

test('animation replay actually replaces the motion preview', async ({ page }) => {
  await page.goto('/design-system');
  const before = await page.locator('.dashboard-mock').elementHandle();
  await page.getByRole('button', { name: messages.ar.replay }).click();
  await expect.poll(() => before.evaluate((el) => el.isConnected)).toBe(false);
  const card = await page.locator('.motion-demo-card').elementHandle();
  await page.getByRole('button', { name: messages.ar.play }).click();
  await expect(page.getByRole('status', { name: messages.ar.loadingPreview })).toBeVisible();
  await expect.poll(() => card.evaluate((el) => el.isConnected)).toBe(false);
  await expect(page.locator('.motion-demo-card')).toBeVisible();
  await expect(page.locator('.motion-demo-card')).toHaveCSS('opacity', '1');
});

test('palette copies the actual hex value', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/design-system');
  await page.getByRole('button', { name: messages.ar.swatches[0] + ' #102D26 — ' + messages.ar.colorCopy }).click();
  await expect(page.locator('.toast')).toContainText('#102D26');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('#102D26');
});

for (const locale of locales) {
  test(`${locale} design passes automated accessibility scan`, async ({ page }) => {
    await page.goto('/design-system');
    await setLocale(page, locale);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.dashboard-mock')).toHaveCSS('opacity', '1');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map(({ id, impact, nodes }) => ({ id, impact, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }))).toEqual([]);
  });
}
