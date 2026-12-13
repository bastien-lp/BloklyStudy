/**
 * The logo's colours, shared by everything that draws with them.
 * --------------------------------------------------------------------------
 * BloklyLogo draws the logo itself; the landing page reuses the same block
 * colours for its family markers and diagrams. Kept out of the component file
 * so React Fast Refresh keeps working (component files export components only).
 */

/** Block and highlight-bar colours, from the top block down: green, yellow, red. */
export const LOGO_BLOCK_COLORS = [
  { fill: '#1FB557', bar: '#68D08E' },
  { fill: '#F4C017', bar: '#D4A511' },
  { fill: '#E8473C', bar: '#F4827A' },
];

/** The dots under the stacked logo, left to right. */
export const LOGO_DOT_COLORS = ['#E8473C', '#F4C017', '#1FB557'];
