// Shared dirty flag for pages with an unsaved form. The owning form calls
// setUnsaved; anything that navigates without a full reload (which would hit
// the form's beforeunload guard) can call confirmLeave first.
let unsaved = false;

export function setUnsaved(value: boolean) {
  unsaved = value;
}

// True when it's safe to leave. Asks the user to confirm when a form has
// unsaved changes.
export function confirmLeave(): boolean {
  return !unsaved || window.confirm("You have unsaved changes. Leave without saving?");
}
