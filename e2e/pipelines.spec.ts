import { test, expect, loadFixture, pm, selectText, toolbarButton, getRecordedCalls, clearRecordings, expectUnchanged, type Page } from './fixtures';

// Command pipelines: plugin stages spliced before / after / in place of a
// command's stage run on the toolbar AND the keymap path; a halting stage cancels.
// Fixture: test/pipelines.html.

const bold = async (page: Page, id: string, via: 'toolbar' | 'key') => {
    await selectText(page, 'plain', id);
    if (via === 'toolbar') await toolbarButton(page, 'bold', id).click();
    else await page.keyboard.press('Control+b');
};

/** The plugin stages that ran, in order (the page's stage call recorders). */
const getStageRuns = async (page: Page): Promise<string[]> => (await getRecordedCalls(page)).map((call) => call.name);

test.describe('pipelines', () => {
    test.beforeEach(async ({ page }) => {
        await loadFixture(page, 'pipelines');
        await clearRecordings(page);
    });

    for (const via of ['toolbar', 'key'] as const) {
        test(`before + after stages wrap the command (${via})`, async ({ page }) => {
            await bold(page, 'around', via);
            await expect(pm(page, 'around').locator('strong')).toHaveText('plain');
            expect(await getStageRuns(page)).toEqual(['around:before', 'around:after']);
        });

        test(`a same-id stage replaces the command (${via})`, async ({ page }) => {
            await bold(page, 'replace', via);
            await expect(pm(page, 'replace').locator('em')).toHaveText('plain');
            await expect(pm(page, 'replace').locator('strong')).toHaveCount(0);
            expect(await getStageRuns(page)).toEqual(['replace:run']);
        });

        test(`a halting stage cancels the command (${via})`, async ({ page }) => {
            await bold(page, 'halt', via);
            expect(await getStageRuns(page)).toEqual(['halt:gate']);
            expect(await expectUnchanged(() => pm(page, 'halt').locator('strong').count())).toBe(0);
            // Gate open → the command runs.
            await page.evaluate(() => ((window as any).fixture.shouldHalt = false));
            await bold(page, 'halt', via);
            await expect(pm(page, 'halt').locator('strong')).toHaveText('plain');
        });
    }

    test('controller.runCommand(name) goes through the pipeline too', async ({ page }) => {
        await selectText(page, 'plain', 'around');
        await page.evaluate(() => (document.getElementById('around') as any).controller.runCommand('bold'));
        await expect(pm(page, 'around').locator('strong')).toHaveText('plain');
        expect(await getStageRuns(page)).toEqual(['around:before', 'around:after']);
    });
});
