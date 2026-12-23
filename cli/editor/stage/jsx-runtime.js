// React's own dev runtime, plus a note of where each element was written. React hands `element.props` to the fiber
// unchanged, so the props object is the key from a node on screen back to its line in the source.
import * as runtime from 'react/jsx-dev-runtime';

export const sources = new WeakMap();
export const Fragment = runtime.Fragment;

export function jsxDEV(type, props, key, isStatic, source, self) {
  const el = runtime.jsxDEV(type, props, key, isStatic, source, self);
  if (source && el && el.props) sources.set(el.props, source);
  return el;
}
