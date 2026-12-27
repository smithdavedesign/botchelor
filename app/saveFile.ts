/** Saves something the page made as a file on this device: no request, nothing sent anywhere. */
export function saveFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = name;
  // The page's own link to its own file: not a click to count (app/engagement.ts).
  a.dataset.private = "";
  // On the page for the click: some browsers ignore a click on a link that isn't.
  document.body.appendChild(a);
  a.click();
  a.remove();
  // An iPhone asks first and reads the file only after the answer.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
