// The floating clock as its own small page, for browsers without an always-on-top window.
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './style.css';
import './float.css';
import { mountFloat } from './float.js';
import { watchTheme } from './theme.js';

watchTheme(window);
mountFloat(window);
