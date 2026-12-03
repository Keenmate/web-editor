import { test, expect, expectConsoleErrors, loadFixture, pm, editor, markdown, caretAfter, expectUnchanged, getRecordedEvents } from './fixtures';

// Form convention (like web-multiselect): `name` → a light-DOM hidden input that
// carries the live value in `contentFormat`; form reset → defaultValue; a disabled
// <fieldset> keeps it out of the submission. Plus the empty-document placeholder.
// Fixture: test/form.html (submit, and the editor's invalid / change / value-format-error, on the
// devkit event recorder).

const body = (page: import('@playwright/test').Page) => page.evaluate(() => (window as any).fixture.formBody() as string[]);
const countEvents = async (page: import('@playwright/test').Page, name: string) => (await getRecordedEvents(page, name)).length;

test.describe('form', () => {
    test.beforeEach(async ({ page }) => loadFixture(page, 'form'));

    test('submits the live value under `name` (one entry), in contentFormat', async ({ page }) => {
        expect(await body(page)).toEqual(['# Initial']);
        await caretAfter(page, 'Initial');
        await page.keyboard.type(' edited');
        expect(await body(page)).toEqual(['# Initial edited']);
        await editor(page).evaluate((el: any) => (el.contentFormat = 'html'));
        await expect.poll(() => body(page)).toEqual(['<h1>Initial edited</h1>']);
    });

    test('a silent `value` assignment still syncs the hidden input', async ({ page }) => {
        await editor(page).evaluate((el: any) => (el.value = '# Assigned'));
        expect(await body(page)).toEqual(['# Assigned']);
        await editor(page).evaluate((el: any) => el.setValue('# Quiet', undefined, { isSilent: true }));
        expect(await body(page)).toEqual(['# Quiet']);
    });

    test('form.reset() restores defaultValue silently (no change, like a native control)', async ({ page }) => {
        await caretAfter(page, 'Initial');
        await page.keyboard.type(' edited');
        await expect.poll(() => countEvents(page, 'change')).toBeGreaterThan(0); // the typing fired its change
        // Forget the typing's changes in the same task as the reset, so only the reset's would count.
        await page.evaluate(() => {
            (window as any).fixture.events.length = 0;
            (document.getElementById('form') as HTMLFormElement).reset();
        });
        expect(await expectUnchanged(() => countEvents(page, 'change'))).toBe(0);
        expect(await markdown(page)).toBe('# Initial');
        expect(await body(page)).toEqual(['# Initial']);
    });

    test('<fieldset disabled> keeps it out of the submission; re-enabling restores', async ({ page }) => {
        await page.evaluate(() => document.getElementById('fs')!.setAttribute('disabled', ''));
        await expect.poll(() => body(page)).toEqual([]);
        await page.evaluate(() => document.getElementById('fs')!.removeAttribute('disabled'));
        await expect.poll(() => body(page)).toEqual(['# Initial']);
    });

    test('getValueFormatCallback formats the submitted value only (el.value stays the document)', async ({ page }) => {
        await editor(page).evaluate((el: any) => {
            el.getValueFormatCallback = ({ value }: { value: string }) => value.toUpperCase();
        });
        await expect.poll(() => body(page)).toEqual(['# INITIAL']);
        await caretAfter(page, 'Initial');
        await page.keyboard.type(' edited');
        expect(await body(page)).toEqual(['# INITIAL EDITED']);
        expect(await editor(page).evaluate((el: any) => el.value)).toBe('# Initial edited');
    });

    test('a throwing getValueFormatCallback blocks the submit (invalid, value-format-error); a working one recovers', async ({ page, consoleErrors }) => {
        const probe = async () => ({ submits: await countEvents(page, 'submit'), invalids: await countEvents(page, 'invalid') });
        const requestSubmit = () => page.evaluate(() => (document.getElementById('form') as HTMLFormElement).requestSubmit());
        await editor(page).evaluate((el: any) => {
            el.getValueFormatCallback = () => {
                throw new Error('boom');
            };
        });
        await expect.poll(() => body(page)).toEqual(['']);
        expect((await getRecordedEvents(page, 'value-format-error')).map((event) => event.detail)).toEqual([
            { message: 'boom', value: '# Initial' },
        ]);
        const state = await editor(page).evaluate((el: any) => ({
            isValid: el.checkValidity(),
            customError: el.validity.customError,
            message: el.validationMessage,
            matches: el.matches(':invalid'),
        }));
        expect(state).toEqual({ isValid: false, customError: true, message: 'The value could not be formatted.', matches: true });
        await requestSubmit();
        // checkValidity() above fired one `invalid`, the blocked submit another; no submit.
        expect(await probe()).toEqual({ submits: 0, invalids: 2 });

        await editor(page).evaluate((el: any) => (el.getValueFormatCallback = ({ value }: { value: string }) => value.toUpperCase()));
        await expect.poll(() => body(page)).toEqual(['# INITIAL']);
        expect(await editor(page).evaluate((el: any) => el.checkValidity() && el.validationMessage === '')).toBe(true);
        await requestSubmit();
        expect(await probe()).toEqual({ submits: 1, invalids: 2 });
        // The callback throws on purpose: the component logs it.
        await expectConsoleErrors(consoleErrors, [/getValueFormatCallback threw/]);
    });

    test('<form novalidate> submits an empty value while getValueFormatCallback throws', async ({ page, consoleErrors }) => {
        await page.evaluate(() => document.getElementById('form')!.setAttribute('novalidate', ''));
        await editor(page).evaluate((el: any) => {
            el.getValueFormatCallback = () => {
                throw new Error('boom');
            };
        });
        await expect.poll(() => body(page)).toEqual(['']);
        await page.evaluate(() => (document.getElementById('form') as HTMLFormElement).requestSubmit());
        expect(await countEvents(page, 'submit')).toBe(1);
        // The callback throws on purpose: the component logs it.
        await expectConsoleErrors(consoleErrors, [/getValueFormatCallback threw/]);
    });

    test('no value → empty document; labels placeholders.document shows while empty', async ({ page }) => {
        const ph = pm(page, 'empty').locator('.we-placeholder');
        await expect(ph).toHaveAttribute('data-placeholder', 'Start writing…');
        await pm(page, 'empty').click();
        await page.keyboard.type('x');
        await expect(ph).toHaveCount(0);
        await page.keyboard.press('Backspace');
        await expect(ph).toHaveCount(1);
    });
});
