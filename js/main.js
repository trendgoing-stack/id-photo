import { defineRoute, startRouter } from './router.js';
import { state } from './state.js';
import { homeView } from './ui/home.js';
import { cameraView } from './ui/camera-view.js';
import { pickView } from './ui/pick.js';
import { editView } from './ui/edit.js';
import { exportView } from './ui/export-view.js';

export const APP_VERSION = '0.2.0';

defineRoute('/', homeView);
defineRoute('/camera', cameraView);
defineRoute('/pick', pickView, () => state.burst.length > 0);
defineRoute('/edit', editView, () => state.source !== null);
defineRoute('/export', exportView, () => state.work !== null);

startRouter(document.getElementById('app'));
