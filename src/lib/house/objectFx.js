/**
 * objectFx — the shop items that do something once placed.
 * --------------------------------------------------------------------------
 * Data only; components/home/ObjectFx draws it. Item id → its effect:
 *   - fog      a cloud that keeps pouring out of `from` and fades as it drifts;
 *   - twinkle  little stars that light up and go out at the `stars` spots,
 *              one after the other over `period` seconds.
 * Spots are fractions of the item's own picture ([0, 0] = its top left
 * corner, [1, 1] = its bottom right), sizes a share of its width.
 */

const PINK = '#F58AD0', BLUE = '#5FC3F2', GOLD = '#F6C75A', LILAC = '#B79AF5', MINT = '#6FE0C4', CORAL = '#F98A72';

export const OBJECT_FX = {
  machineFumee: { kind: 'fog', from: [0.85, 0.64] },

  bouleDisco: { kind: 'twinkle', period: 4.2, stars: [
    { at: [0.33, 0.42], size: 0.3, color: BLUE },  { at: [0.68, 0.76], size: 0.22, color: PINK },
    { at: [0.93, 0.28], size: 0.2, color: GOLD },  { at: [0.56, 0.52], size: 0.18, color: LILAC },
    { at: [0.07, 0.3], size: 0.18, color: BLUE },  { at: [0.76, 0.47], size: 0.26, color: GOLD },
    { at: [0.1, 0.88], size: 0.18, color: CORAL }, { at: [0.35, 0.72], size: 0.2, color: MINT },
    { at: [0.92, 0.85], size: 0.18, color: LILAC },
  ] },
  bouleDiscoRose: { kind: 'twinkle', period: 4.2, stars: [
    { at: [0.33, 0.5], size: 0.3, color: LILAC },  { at: [0.72, 0.8], size: 0.24, color: BLUE },
    { at: [0.93, 0.36], size: 0.2, color: PINK },  { at: [0.55, 0.6], size: 0.18, color: MINT },
    { at: [0.08, 0.36], size: 0.18, color: BLUE }, { at: [0.76, 0.54], size: 0.26, color: PINK },
    { at: [0.07, 0.8], size: 0.18, color: LILAC }, { at: [0.4, 0.8], size: 0.2, color: GOLD },
    { at: [0.94, 0.9], size: 0.16, color: MINT },
  ] },

  fontaineFeu: { kind: 'twinkle', period: 2.4, stars: [
    { at: [0.5, 0.57], size: 0.34, color: GOLD },  { at: [0.2, 0.16], size: 0.2, color: BLUE },
    { at: [0.86, 0.29], size: 0.2, color: PINK },  { at: [0.07, 0.42], size: 0.16, color: CORAL },
    { at: [0.66, 0.1], size: 0.18, color: PINK },  { at: [0.36, 0.3], size: 0.18, color: GOLD },
    { at: [0.92, 0.5], size: 0.16, color: BLUE },  { at: [0.17, 0.66], size: 0.18, color: PINK },
    { at: [0.42, 0.06], size: 0.16, color: GOLD }, { at: [0.8, 0.68], size: 0.18, color: BLUE },
    { at: [0.63, 0.36], size: 0.2, color: MINT },
  ] },
  ciergeRose: { kind: 'twinkle', period: 1.8, stars: [
    { at: [0.5, 0.42], size: 0.4, color: PINK },   { at: [0.21, 0.19], size: 0.22, color: BLUE },
    { at: [0.8, 0.66], size: 0.22, color: BLUE },  { at: [0.12, 0.43], size: 0.2, color: PINK },
    { at: [0.79, 0.19], size: 0.24, color: MINT }, { at: [0.24, 0.66], size: 0.2, color: LILAC },
    { at: [0.88, 0.42], size: 0.18, color: PINK }, { at: [0.6, 0.12], size: 0.16, color: GOLD },
  ] },
  ciergeCorail: { kind: 'twinkle', period: 1.8, stars: [
    { at: [0.52, 0.4], size: 0.4, color: GOLD },   { at: [0.24, 0.18], size: 0.22, color: MINT },
    { at: [0.83, 0.64], size: 0.22, color: MINT }, { at: [0.12, 0.4], size: 0.2, color: CORAL },
    { at: [0.83, 0.17], size: 0.24, color: BLUE }, { at: [0.25, 0.65], size: 0.2, color: CORAL },
    { at: [0.92, 0.4], size: 0.18, color: CORAL }, { at: [0.62, 0.1], size: 0.16, color: GOLD },
  ] },
};
