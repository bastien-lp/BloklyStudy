/**
 * aboutIntent — asks the About page to open on its contact form.
 * --------------------------------------------------------------------------
 * Another page (the house's welcome message, say) calls openAboutContact()
 * just before switching to the About tab; the About page takes the request
 * once when it mounts (takeAboutContact) and scrolls to the form. Kept in
 * memory only: nothing is stored.
 */

let wantContact = false;

/** The About page should show its contact form next time it opens. */
export function openAboutContact() {
  wantContact = true;
}

/** Whether the contact form was asked for, once (the request is cleared). */
export function takeAboutContact() {
  const asked = wantContact;
  wantContact = false;
  return asked;
}
