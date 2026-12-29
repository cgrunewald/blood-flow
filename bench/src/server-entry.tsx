import { layout } from '@blood-flow/core';
import { renderToString } from 'react-dom/server';
import { Page, ready } from './server';
export { layout };
export const render = () => renderToString(<Page />);
export const load = ready;
