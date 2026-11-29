/*
 * The editor fixture pages' event log — the devkit event recorder (rulebook testing.md).
 *
 * recordEditorEvents(element) records the element's `change` / `view-mode-change` / `action`
 * events (attachEventRecorder → window.fixture.events; specs read them with getRecordedEvents)
 * with one summary value as the detail — `contentFormat`, `viewMode`, `action` — and prints each
 * as `type:summary` on the page's `<pre data-testid="<area>-log">`. `config.mapDetails` replaces a
 * type's summary (modes.html records the whole view-mode-change detail; an object detail prints
 * its values joined with `:`).
 */
import { attachEventRecorder } from '@keenmate/web-components-devkit/fixtures';

const EDITOR_EVENT_NAMES = ['change', 'view-mode-change', 'action'];

const DETAIL_SUMMARIES = {
    change: (detail) => detail.contentFormat,
    'view-mode-change': (detail) => detail.viewMode,
    action: (detail) => detail.action,
};

/** `type:summary` — the line format the pages printed before the recorders. */
function renderLogLine(name, detail) {
    const summary = detail !== null && typeof detail === 'object' ? Object.values(detail).join(':') : String(detail);
    return `${name}:${summary}`;
}

/**
 * @param {HTMLElement} element
 * @param {{ mapDetails?: Record<string, (detail: any) => unknown> }} [config]
 */
export function recordEditorEvents(element, { mapDetails = {} } = {}) {
    const detailMappers = { ...DETAIL_SUMMARIES, ...mapDetails };
    return attachEventRecorder(element, EDITOR_EVENT_NAMES, {
        mapDetail: (detail, event) => detailMappers[event.type](detail),
        renderLogLine,
    });
}
