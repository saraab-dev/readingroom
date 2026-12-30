// The light of a late afternoon, in one place for the app and the baker (tools/bake.mjs). Linear; the camera's exposure is in
// materials.js. ALBEDO: how much of the light each material gives back, on the whole (its picture's mean).
export const SUNLIGHT = [13, 9.4, 5.5]; // on a surface square to it
export const SKY = { high: [7.2, 5.9, 4.1], low: [2.0, 1.75, 0.95] }; // through the window: over the trees, and the garden
// what is always about in a room, from doors and corners nobody drew: it only softens the darkest places
export const FILL = [1.5, 1.14, 0.78];
export const ALBEDO = {
  wood: [0.46, 0.28, 0.14], woodLace: [0.46, 0.28, 0.14], wall: [0.86, 0.84, 0.8], trim: [0.9, 0.88, 0.84], floor: [0.33, 0.165, 0.08], stone: [0.7, 0.68, 0.64], rug: [0.13, 0.135, 0.075],
  linen: [0.86, 0.84, 0.8], knit: [0.88, 0.86, 0.82], cushion: [0.04, 0.07, 0.03], leather: [1, 1, 1], edges: [1, 1, 1], leaf: [1, 1, 1], petal: [1, 1, 1],
  basket: [1, 1, 1], ceramic: [1, 1, 1], paint: [1, 1, 1], brass: [0.42, 0.3, 0.13], black: [1, 1, 1], grille: [1, 1, 1], print: [0.6, 0.52, 0.38], gap: [1, 1, 1], earth: [1, 1, 1],
};
