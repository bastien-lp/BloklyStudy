/**
 * notebookPaper — what a notebook page looks like before any ink.
 * --------------------------------------------------------------------------
 * A warm paper colour and the ruling (blank, lined or grid), drawn with CSS
 * gradients so a page costs no bitmap. Spacings are in page units (pages are
 * 1000 units wide), so the ruling scales with the page and stays aligned with
 * the ink at every zoom.
 */

export const PAPERS = ['blank', 'lined', 'grid'];
export const PAPER_COLOR = '#FFFDF7';
const LINE = 'rgba(70, 110, 160, .22)';
const LINE_STEP = 34;   // lined: distance between lines
const LINE_TOP = 90;    // lined: top margin before the first line
const GRID_STEP = 25;   // grid: square side

/** CSS background for a paper, `k` being the px size of one page unit. */
export function paperPattern(paper, k) {
  if (paper === 'lined') {
    const step = LINE_STEP * k;
    return {
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${step - 1}px, ${LINE} ${step - 1}px, ${LINE} ${step}px)`,
      backgroundPosition: `0 ${LINE_TOP * k}px`,
    };
  }
  if (paper === 'grid') {
    const step = GRID_STEP * k;
    return {
      backgroundImage: `linear-gradient(to bottom, ${LINE} 1px, transparent 1px), linear-gradient(to right, ${LINE} 1px, transparent 1px)`,
      backgroundSize: `${step}px ${step}px`,
    };
  }
  return {};
}
