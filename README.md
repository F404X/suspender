# F404X Suspender

Browser extension for Chrome, Chromium-based browsers (Edge, Brave, Opera, Vivaldi) and Firefox.
It puts idle tabs to sleep so they use almost no memory or CPU, and wakes them where you left off.

## Install
Chromium 121 or later:
1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder. Keep the folder: deleting it removes the extension.

Firefox 128 or later:
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and choose `manifest.json`. Firefox removes temporary add-ons when it closes;
   a permanent install needs the extension signed at [addons.mozilla.org](https://addons.mozilla.org/developers/).

## Use
- **Suspend:** right-click the page and choose **Suspend tab**, press Alt+Shift+S, or use the toolbar button. In Firefox the tab strip's menu has it too. With several tabs selected, all of them are suspended.
- **Wake:** click anywhere on the sleeping page, or press Enter or Space. A setting wakes tabs as soon as you open them.
- **Automatic:** tabs you haven't opened for 30 minutes are suspended. Pinned tabs, tabs playing sound, tabs with unsaved text and sites you list are left alone. All of this can be changed in the settings.

## How it works
The tab moves to a small local page, which asks the browser to unload it as soon as it is out of sight. What is left
is the browser's own entry for the tab. The page's address and title are in the sleeping page's address, and scroll
position and form fields are in the tab's history, all of which the browser saves to disk. Settings and the backup list
are also on disk, and the background worker only runs when there is something to do.

## Limits
- Browsers may close sleeping tabs when an extension is turned off or removed. Wake them or use **Copy addresses** in the settings first. After an update, closed ones are reopened automatically, without their scroll position.
- Waking loads the page again, so state that lives only in its scripts (a video's position, an unsaved drawing) is lost. Forms opened by a POST request may ask to be sent again.
- In Firefox, typed text is restored in standard fields only, not in rich text editors. It is stored on disk until the tab wakes; passwords and card fields are never stored.
- Browser pages, local files and private windows are never suspended.
- No data is collected. Everything stays on the device.

## Tests
`node --test`

## License
Apache License 2.0, see `LICENSE`. Fonts: IBM Plex Sans and Space Grotesk, SIL Open Font License (see `fonts/`).
