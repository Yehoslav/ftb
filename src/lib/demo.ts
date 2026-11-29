import { PUBLIC_DEMO } from '$env/static/public';

/**
 * True when this build targets the colleague-facing demo site. The server hook
 * also reads PUBLIC_DEMO at runtime to set X-Robots-Tag on every response.
 *
 * Set the Docker build arg to "1" if the rendered robots meta tag is needed;
 * the runtime environment variable controls the response header. Do not gate
 * on $app/environment dev — the demo is a production build.
 */
export const isDemo = ['1', 'true', 'TRUE'].includes(PUBLIC_DEMO);
