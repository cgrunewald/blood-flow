import { layout } from '@blood-flow/core';
import { BloodFlow } from '@blood-flow/react';
import { renderToString } from 'react-dom/server';
import { Page, ready } from './server';
export { layout };
export const render = (auto = false) => renderToString(<Page auto={auto} />);
export const load = ready;
/** One node has no size, so a server can't arrange them. */
export const renderLoose = () => renderToString(<BloodFlow nodes={['a', 'b'].map((id) => ({ id, position: { x: 0, y: 0 }, data: {}, ...(id === 'a' && { width: 9, height: 9 }) }))} edges={[]} autoLayout />);
