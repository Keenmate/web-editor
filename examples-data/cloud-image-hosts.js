// The host side of the plugins page's cloud-image demos (PP01, PP03): what an app would give the
// editor as its `interactionHost` — a thumbnail picker for the `cloud-picker` request and a crop
// dialog for the `crop-editor` one — plus a fake upload. Demo machinery, not part of the editor:
// the dialogs are plain DOM (styled by the page's .pick-* rules) and honour the run's abort signal.

const REMOTE_IMAGES = [
    { url: 'https://picsum.photos/id/1025/480/320', name: 'pup' },
    { url: 'https://picsum.photos/id/1039/480/320', name: 'falls' },
    { url: 'https://picsum.photos/id/1062/480/320', name: 'shore' },
];

/** Open a modal card; `render(card, close)` fills it. Resolves with what `render`'s handlers pass to `close`. */
function openModal(title, signal, render) {
    return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'pick-modal';
        const card = document.createElement('div');
        card.className = 'pick-card';
        const heading = document.createElement('div');
        heading.className = 'pick-title';
        heading.textContent = title;
        card.append(heading);
        overlay.append(card);
        const handleAbort = () => close({ isCancelled: true });
        const close = (result) => {
            signal.removeEventListener('abort', handleAbort);
            overlay.remove();
            resolve(result);
        };
        signal.addEventListener('abort', handleAbort);
        render(card, close);
        document.body.append(overlay);
    });
}

function createButton(text, className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    if (className) button.className = className;
    button.addEventListener('click', onClick);
    return button;
}

/** A row of thumbnails; a click resolves with that image. */
function renderPicker(images, card, close) {
    const grid = document.createElement('div');
    grid.className = 'pick-grid';
    for (const image of images) {
        const thumbnail = document.createElement('img');
        thumbnail.src = image.url;
        thumbnail.alt = image.name;
        thumbnail.title = image.width ? `${image.name} · ${image.width}×${image.height}` : image.name;
        thumbnail.addEventListener('click', () => close({ isCancelled: false, value: image }));
        grid.append(thumbnail);
    }
    const actions = document.createElement('div');
    actions.className = 'pick-actions';
    actions.append(createButton('Cancel', 'btn-outline', () => close({ isCancelled: true })));
    card.append(grid, actions);
}

/** PP01's host: a picker over remote images. */
export const remotePickerHost = {
    request: (request) => openModal(request.title, request.signal, (card, close) => renderPicker(REMOTE_IMAGES, card, close)),
};

/** A fake upload: wait a beat (so the lock is visible), then answer the picked url. */
export const uploadWithDelay = ({ asset }) => new Promise((resolve) => setTimeout(() => resolve(asset.url), 700));

/**
 * A CORS-safe local catalog: generated swatches as data URLs, so the crop stage can draw them to a
 * canvas and read the pixels back (a remote cross-origin image would taint the canvas).
 */
function createSwatch(name, color, width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = color;
    context.fillRect(0, 0, width, height);
    const unit = Math.min(width, height);
    context.fillStyle = 'rgba(255,255,255,.95)';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `bold ${Math.round(unit / 6)}px system-ui, sans-serif`;
    context.fillText(name, width / 2, height / 2 - unit / 14);
    context.font = `${Math.round(unit / 12)}px ui-monospace, monospace`;
    context.fillText(`${width}×${height}`, width / 2, height / 2 + unit / 9);
    return { url: canvas.toDataURL('image/png'), name, width, height };
}

const SWATCHES = [
    createSwatch('Sunset', '#f59e0b', 640, 400),
    createSwatch('Forest', '#16a34a', 400, 600),
    createSwatch('Ocean', '#0ea5e9', 800, 450),
    createSwatch('Berry', '#db2777', 500, 500),
];

/** Crop a data-URL image to `aspect` ('free' | 'W:H'), centred → a new data URL. */
function cropToAspect(source, aspect) {
    return new Promise((resolve) => {
        const image = new Image();
        image.onload = () => {
            let cropWidth = image.width;
            let cropHeight = image.height;
            if (aspect !== 'free') {
                const [aspectWidth, aspectHeight] = aspect.split(':').map(Number);
                const target = aspectWidth / aspectHeight;
                if (cropWidth / cropHeight > target) cropWidth = Math.round(cropHeight * target);
                else cropHeight = Math.round(cropWidth / target);
            }
            const canvas = document.createElement('canvas');
            canvas.width = cropWidth;
            canvas.height = cropHeight;
            canvas.getContext('2d').drawImage(image, Math.round((image.width - cropWidth) / 2), Math.round((image.height - cropHeight) / 2),
                cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
            resolve({ src: canvas.toDataURL('image/png'), width: cropWidth, height: cropHeight });
        };
        image.src = source;
    });
}

/** The crop dialog: a preview and an aspect picker; Apply resolves with the cropped image. */
function renderCropEditor(source, card, close) {
    const preview = document.createElement('img');
    preview.className = 'crop-prev';
    preview.src = source;
    preview.alt = 'preview';
    const row = document.createElement('label');
    row.className = 'crop-row';
    const aspectSelect = document.createElement('select');
    for (const aspect of ['free', '1:1', '3:4', '16:9']) aspectSelect.append(new Option(aspect, aspect));
    row.append('aspect: ', aspectSelect);
    const actions = document.createElement('div');
    actions.className = 'pick-actions';
    actions.append(
        createButton('Cancel', 'btn-outline', () => close({ isCancelled: true })),
        createButton('Apply crop', '', async () => close({ isCancelled: false, value: await cropToAspect(source, aspectSelect.value) })),
    );
    card.append(preview, row, actions);
}

/** PP03's host: the swatch picker for `cloud-picker`, the crop dialog for `crop-editor`. */
export const cropHost = {
    request(request) {
        if (request.kind === 'cloud-picker') return openModal(request.title, request.signal, (card, close) => renderPicker(SWATCHES, card, close));
        if (request.kind === 'crop-editor') return openModal(request.title, request.signal, (card, close) => renderCropEditor(request.payload.src, card, close));
        return Promise.resolve({ isCancelled: true });
    },
};
