import { expect, test } from '@playwright/test';
import { gotoStory } from './helpers';

const fields = [
  {
    story: 'text-inputs-input--small',
    selector: 'input',
  },
  {
    story: 'text-inputs-textarea--all-sizes',
    selector: '[contenteditable="true"][aria-label="Small"]',
  },
  {
    story: 'text-inputs-textarea--plain-opt-out',
    args: 'size:sm',
    selector: 'textarea:not([hidden])',
  },
  {
    story: 'chat-chatcomposer--mobile-keyboard-shell',
    selector: '[data-slot="chat-composer-input"]',
  },
  {
    story: 'choice-inputs-select--searchable',
    trigger: '[data-slot="select-trigger"]',
    selector: '[data-slot="select-search"] input',
  },
  {
    story: 'choice-inputs-dropdown--searchable',
    trigger: '#storybook-root button',
    selector: '[data-slot="dropdown-search-input"]',
  },
  {
    story: 'clinical-lists-codelookup--all-domains',
    selector: '[data-slot="code-lookup-search"] input',
  },
  {
    story: 'text-inputs-phoneinputgroup--prefilled',
    selector: '[data-slot="phone-type-select"]',
  },
  {
    story: 'text-inputs-tageditor--small',
    selector: '[data-slot="tag-editor"] input',
  },
] as const;

const composedFields = [
  {
    story: 'providers-providersearchbar--default',
    selector: '[data-slot="provider-search-input"] [data-slot="input"]',
  },
  {
    story: 'providers-providersettings--default',
    selector: '[data-slot="provider-settings"] [data-slot="input"]',
  },
  {
    story: 'services-servicepricingmanager--default',
    selector: '[data-slot="service-pricing-filters"] [data-slot="input"]',
  },
] as const;

test.describe('phone input font sizes', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  for (const field of [...fields, ...composedFields]) {
    test(`${field.story} remains at least 16px in both orientations`, async ({
      page,
    }) => {
      await gotoStory(page, field.story, {
        args: 'args' in field ? field.args : undefined,
      });
      if ('trigger' in field) {
        await page.locator(field.trigger).first().click();
      }
      const input = page.locator(field.selector).first();
      await expect(input).toBeVisible();
      expect(
        await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)
      ).toBe(true);
      const viewportMeta = await page
        .locator('meta[name="viewport"]')
        .getAttribute('content');
      expect(viewportMeta).not.toMatch(/user-scalable\s*=\s*no/i);
      expect(viewportMeta).not.toMatch(/maximum-scale\s*=\s*1(?:\D|$)/i);

      for (const condensed of [false, true]) {
        await page.evaluate(
          (enabled) => document.body.classList.toggle('condensed', enabled),
          condensed
        );
        for (const viewport of [
          { width: 390, height: 844 },
          { width: 844, height: 390 },
        ]) {
          await page.setViewportSize(viewport);
          if ('trigger' in field && !(await input.isVisible())) {
            await page.locator(field.trigger).first().click();
          }
          await expect
            .poll(() =>
              input.evaluate((element) =>
                parseFloat(getComputedStyle(element).fontSize)
              )
            )
            .toBeGreaterThanOrEqual(16);
        }
      }
    });
  }

  for (const { story, option } of [
    { story: 'default', option: 'Apple' },
    { story: 'searchable', option: 'Japan' },
  ]) {
    test(`select ${story} shows and selects options in both orientations`, async ({
      page,
    }) => {
      await gotoStory(page, `choice-inputs-select--${story}`);
      const trigger = page.getByRole('combobox').first();
      const list = page.getByRole('listbox');

      for (const viewport of [
        { width: 390, height: 844 },
        { width: 844, height: 390 },
      ]) {
        await page.setViewportSize(viewport);
        await trigger.click();
        await expect
          .poll(() => list.evaluate((element) => element.clientHeight))
          .toBeGreaterThanOrEqual(60);

        if (story === 'searchable') {
          expect(
            await list.evaluate(
              (element) => element.scrollHeight > element.clientHeight
            )
          ).toBe(true);
          await page
            .getByRole('textbox', { name: 'Search options' })
            .fill(option);
        }
        await page.getByRole('option', { name: option }).click();
        await expect(trigger).toContainText(option);
      }
    });
  }

  test('editing a sent message keeps the touch font size', async ({ page }) => {
    await gotoStory(page, 'superchat-inbox--playground');
    await page
      .locator('[data-slot="superchat-conversation-list"] button')
      .first()
      .click();
    await page.getByRole('button', { name: 'Message actions' }).first().click();
    await page.getByRole('menuitem', { name: 'Edit message' }).click();
    const editor = page.getByRole('textbox', { name: 'Edit message' });
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(editor).toHaveCSS('font-size', '16px');
    }
  });

  test('editing a queued message keeps the touch font size', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-ozwellchat--queued-message-and-navigation');
    await page.getByRole('button', { name: 'Edit queued message' }).click();
    const editor = page.getByRole('textbox', { name: 'Edit queued message' });
    await expect(editor).toHaveCSS('font-size', '16px');
  });

  test('small plain and rich fields respect root text size and RTL input', async ({
    page,
  }) => {
    const text = 'مرحبا بكم — معلومات إضافية';
    for (const [story, selector, rich] of [
      ['text-inputs-input--small', 'input', false],
      [
        'text-inputs-textarea--all-sizes',
        '[contenteditable="true"][aria-label="Small"]',
        true,
      ],
    ] as const) {
      await gotoStory(page, story);
      const input = page.locator(selector).first();
      await expect(input).toBeVisible();
      await page.evaluate(() => {
        document.documentElement.dir = 'rtl';
        document.documentElement.style.fontSize = '12px';
      });
      await expect(input).toHaveCSS('font-size', '16px');
      await input.fill(text);
      if (rich) await expect(input).toHaveText(text);
      else await expect(input).toHaveValue(text);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '24px';
      });
      await expect(input).toHaveCSS('font-size', '21px');
    }
  });

  test('chat composer preserves enlarged mobile text below sm', async ({
    page,
  }) => {
    await gotoStory(page, 'chat-chatcomposer--mobile-keyboard-shell');
    const input = page.locator('[data-slot="chat-composer-input"]');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '24px';
    });
    await expect(input).toHaveCSS('font-size', '24px');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(input).toHaveCSS('font-size', '21px');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '12px';
    });
    await expect(input).toHaveCSS('font-size', '16px');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(input).toHaveCSS('font-size', '16px');
  });
});

test.describe('desktop input font sizes', () => {
  test.use({
    viewport: { width: 1024, height: 768 },
    isMobile: false,
    hasTouch: false,
  });

  test('preserves the small and condensed sizes without touch', async ({
    page,
  }) => {
    expect(
      await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)
    ).toBe(false);
    for (const field of fields.slice(0, 4)) {
      await gotoStory(page, field.story, {
        args: 'args' in field ? field.args : undefined,
      });
      const input = page.locator(field.selector).first();
      await expect(input).toHaveCSS('font-size', '14px');
      await page.evaluate(() => document.body.classList.add('condensed'));
      await expect(input).toHaveCSS('font-size', '12px');
    }
  });

  test('preserves composed field sizes without touch', async ({ page }) => {
    for (const field of composedFields) {
      await gotoStory(page, field.story);
      const input = page.locator(field.selector).first();
      await expect(input).toHaveCSS('font-size', '16px');
      await page.evaluate(() => document.body.classList.add('condensed'));
      await expect(input).toHaveCSS('font-size', '12px');
    }
  });
});
