import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './app';
import { iniciarSync } from './sync/sync';
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles.css';

render(<App />, document.getElementById('app')!);
iniciarSync();
registerSW({ immediate: true });
