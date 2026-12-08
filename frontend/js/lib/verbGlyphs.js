// Verb glyphs (pure): a small picture of what each quest verb does, drawn as strokes in a box from
// -1 to 1 (y up). The Anvil bends them from gilt wire and stands them on the vessels
// (alembicScene.js). A stroke is one of:
//   ['l', x1, y1, x2, y2]               a line
//   ['p', closed, [x, y], [x, y], ...]  a polyline
//   ['a', cx, cy, r, from, to]          an arc (radians, counter-clockwise from +x)
//   ['c', cx, cy, r]                    a circle
//   ['d', x, y]                         a dot

import { ownVerbIndex } from './quests.js';

/** @typedef {any[]} Stroke */

/** A cog: a hub, a rim and its teeth. @returns {Stroke[]} */
function cog() {
    const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    const teeth = Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return ['p', false, at(0.55, a - 0.2), at(0.86, a - 0.13), at(0.86, a + 0.13), at(0.55, a + 0.2)];
    });
    return [['c', 0, 0, 0.55], ['c', 0, 0, 0.2], ...teeth];
}

/** @type {Record<string, Stroke[]>} */
export const GLYPH = {
    // a shopping cart: handle, basket, two wheels
    cart: [['p', false, [-0.95, 0.65], [-0.7, 0.65], [-0.45, -0.3], [0.65, -0.3], [0.85, 0.35], [-0.6, 0.35]],
        ['l', -0.52, 0.02, 0.75, 0.02], ['c', -0.3, -0.62, 0.14], ['c', 0.5, -0.62, 0.14]],
    // a magnifying glass, with a glint
    magnifier: [['c', -0.2, 0.2, 0.55], ['l', 0.19, -0.19, 0.85, -0.85], ['a', -0.2, 0.2, 0.36, 1.9, 2.9]],
    // a drafting compass: hinge, two legs, the bar between them
    compass: [['c', 0, 0.72, 0.15], ['l', 0, 0.87, 0, 1.05], ['l', -0.07, 0.59, -0.6, -0.95], ['l', 0.07, 0.59, 0.6, -0.95],
        ['a', 0, 0.72, 1.0, -1.93, -1.21], ['d', -0.6, -0.95]],
    // a wireframe cube (a model)
    cube: [['p', true, [0, 0.9], [0.78, 0.45], [0, 0], [-0.78, 0.45]], ['l', -0.78, 0.45, -0.78, -0.45], ['l', 0, 0, 0, -0.9],
        ['l', 0.78, 0.45, 0.78, -0.45], ['p', false, [-0.78, -0.45], [0, -0.9], [0.78, -0.45]]],
    // a rocket: body, porthole, fins, flame
    rocket: [['p', true, [0, 1], [0.3, 0.55], [0.3, -0.45], [-0.3, -0.45], [-0.3, 0.55]], ['c', 0, 0.25, 0.13],
        ['p', false, [0.3, -0.05], [0.55, -0.55], [0.3, -0.45]], ['p', false, [-0.3, -0.05], [-0.55, -0.55], [-0.3, -0.45]],
        ['p', false, [-0.15, -0.45], [0, -0.95], [0.15, -0.45]]],
    // a megaphone, sound going out
    megaphone: [['p', true, [-0.55, 0.2], [0.35, 0.6], [0.35, -0.6], [-0.55, -0.2]], ['p', false, [-0.55, 0.2], [-0.8, 0.2], [-0.8, -0.2], [-0.55, -0.2]],
        ['p', false, [-0.2, -0.36], [-0.25, -0.75], [-0.05, -0.75], [0, -0.44]], ['a', 0.35, 0, 0.3, -0.9, 0.9], ['a', 0.35, 0, 0.55, -0.8, 0.8]],
    // a key
    key: [['c', -0.55, 0, 0.35], ['l', -0.2, 0, 0.95, 0], ['l', 0.6, 0, 0.6, -0.32], ['l', 0.82, 0, 0.82, -0.32]],
    // two chevrons climbing to a bar
    chevrons: [['p', false, [-0.7, -0.1], [0, 0.6], [0.7, -0.1]], ['p', false, [-0.7, -0.65], [0, 0.05], [0.7, -0.65]], ['l', -0.6, 0.92, 0.6, 0.92]],
    // an arrow down into a tray
    tray: [['p', false, [-0.85, -0.2], [-0.85, -0.8], [0.85, -0.8], [0.85, -0.2]],
        ['p', false, [-0.85, -0.2], [-0.4, -0.2], [-0.25, -0.45], [0.25, -0.45], [0.4, -0.2], [0.85, -0.2]],
        ['l', 0, 0.95, 0, -0.15], ['p', false, [-0.35, 0.2], [0, -0.15], [0.35, 0.2]]],
    cog: cog(),
    // a tick in a ring
    check: [['c', 0, 0, 0.85], ['p', false, [-0.45, 0.02], [-0.12, -0.35], [0.5, 0.38]]],
    // a jigsaw piece, knobs on top and right
    puzzle: [['p', false, [0.6, -0.15], [0.6, -0.6], [-0.6, -0.6], [-0.6, 0.6], [-0.15, 0.6]], ['a', 0, 0.75, 0.21, -Math.PI / 4, (Math.PI * 5) / 4],
        ['l', 0.15, 0.6, 0.6, 0.6], ['l', 0.6, 0.6, 0.6, 0.15], ['a', 0.75, 0, 0.21, -(Math.PI * 3) / 4, (Math.PI * 3) / 4]],
    // a hammer: head and handle
    hammer: [['p', true, [-0.75, 0.45], [0.45, 0.45], [0.45, 0.85], [-0.75, 0.85]], ['l', -0.95, 0.52, -0.95, 0.78], ['l', -0.95, 0.65, -0.75, 0.65],
        ['p', true, [-0.12, 0.45], [0.12, 0.45], [0.12, -0.95], [-0.12, -0.95]]],
    // a plug: two prongs, body, cord
    plug: [['l', -0.18, 0.3, -0.18, 0.85], ['l', 0.18, 0.3, 0.18, 0.85], ['p', true, [-0.4, 0.3], [0.4, 0.3], [0.4, -0.25], [0.15, -0.5], [-0.15, -0.5], [-0.4, -0.25]],
        ['p', false, [0, -0.5], [0, -0.72], [0.15, -0.88], [0.45, -0.95]]],

    // the spares (alchemical signs), for verbs that have no picture yet
    sulphur: [['p', true, [-0.5, 0.05], [0.5, 0.05], [0, 0.9]], ['l', 0, 0.05, 0, -1], ['l', -0.4, -0.45, 0.4, -0.45]],
    moon: [['a', 0, 0, 0.8, Math.PI / 2, Math.PI * 1.5], ['a', 0.4, 0, 0.894, 2.034, 4.249]],
    copper: [['c', 0, 0.35, 0.5], ['l', 0, -0.15, 0, -1], ['l', -0.35, -0.6, 0.35, -0.6]],
    iron: [['c', -0.2, -0.2, 0.5], ['l', 0.154, 0.154, 0.75, 0.75], ['l', 0.75, 0.75, 0.3, 0.75], ['l', 0.75, 0.75, 0.75, 0.3]],
    antimony: [['c', 0, -0.3, 0.55], ['l', 0, 0.25, 0, 1], ['l', -0.3, 0.65, 0.3, 0.65]],
    lead: [['l', -0.35, 1, -0.35, -0.4], ['l', -0.7, 0.6, 0, 0.6], ['p', false, [-0.35, 0.1], [0.1, 0.25], [0.45, 0.05], [0.45, -0.4], [0.15, -0.8], [0.4, -1]]],
    tin: [['l', 0.3, 0.9, 0.3, -1], ['l', -0.75, -0.3, 0.8, -0.3], ['p', false, [-0.75, -0.3], [-0.8, 0.3], [-0.55, 0.75], [-0.15, 0.85]]],
    verdigris: [['c', 0, 0, 0.8], ['l', -0.8, 0, 0.8, 0], ['l', 0, -0.8, 0, 0.8]],
};

/** Verbs with a picture: the built-in quest verbs (quests.js VERBS) and common ones of your own. */
export const VERB_GLYPHS = {
    Acquire: 'cart', Research: 'magnifier', Design: 'compass', Prototype: 'cube', Deploy: 'rocket',
    Publish: 'megaphone', Resolve: 'key', Upgrade: 'chevrons',
    Collect: 'tray', Configure: 'cog', Validate: 'check', Assemble: 'puzzle', Fabricate: 'hammer', Install: 'plug',
};
const SPARE_GLYPHS = ['sulphur', 'moon', 'copper', 'iron', 'antimony', 'lead', 'tin', 'verdigris'];

/**
 * A verb's glyph name: its picture; for another verb of yours, the spares in the order you made
 * your verbs; otherwise a spare picked by its spelling.
 * @param {string} verb
 */
export function glyphOf(verb) {
    if (VERB_GLYPHS[verb]) return VERB_GLYPHS[verb];
    const mine = ownVerbIndex(verb);
    if (mine >= 0) return SPARE_GLYPHS[mine % SPARE_GLYPHS.length];
    let h = 0;
    for (const ch of verb.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SPARE_GLYPHS[h % SPARE_GLYPHS.length];
}
