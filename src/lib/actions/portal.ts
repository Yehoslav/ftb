/**
 * Reparent a node to `document.body`.
 *
 * Modals use fixed positioning, but a fixed element is still trapped by an
 * ancestor that creates a stacking context (sticky headers, backdrops, the
 * properties sidebar). Moving the overlay to the body keeps its z-index
 * meaningful no matter where the trigger lives.
 */
export function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return {
        destroy() {
            node.remove();
        },
    };
}
