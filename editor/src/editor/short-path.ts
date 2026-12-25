import type { StartServer } from './types';

/** Where new work goes, with the home folder as ~. */
export const shortPath = ({ cwd, name }: StartServer) => (name ? `${cwd}/${name}` : cwd).replace(/^\/(Users|home)\/[^/]+/, '~');
