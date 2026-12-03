# Save to Curioflow

Save the current page to your Curioflow library from the Chrome or Chromium toolbar. After the save is confirmed, select **Open article** to read it in Curioflow. The extension works with self-hosted servers.

<p>
  <img src="../../docs/screenshots/chrome-extension.png" alt="Save to Curioflow Chrome extension popup confirming a saved page" width="340" />
</p>

## Install and use

1. Open [Save to Curioflow in the Chrome Web Store](https://chromewebstore.google.com/detail/save-to-curioflow/pmllmlmnfbddhbkgpngnmgdphpnmbbkl) and select **Add to Chrome**.
2. Pin **Save to Curioflow** to the toolbar. Click its icon and select **Set server address**.
3. Enter the HTTPS base URL of your Curioflow server, such as `https://reader.example.com` or `https://reader.example.com:8443`. If you paste the server’s `/home` URL, the extension uses its base URL automatically. Select **Save settings** and grant the requested access.
4. Select **Sign in to Curioflow** and sign in using the same browser profile.
5. Open the page you want to save and click the extension icon or press `Alt+Shift+S`. After saving, select **Open article**. You can change the shortcut at `chrome://extensions/shortcuts`.

The extension stores the server address locally. To change it, select **Settings** in the popup or **Extension options** on the extension's details page. If your reverse proxy uses HTTP Basic Auth, authenticate in the browser before saving.

## Behavior and permissions

- The extension sends the current page URL to `POST /api/urls` using your Curioflow session cookie. There is no extra server setup, token to copy, or password to store in the extension.
- Curioflow fetches and extracts the article on the server. Pages that require a separate website login may be inaccessible to the server. The popup confirms when the URL is saved. Article extraction runs in the background.
- `activeTab` lets the extension read the current page URL and title when you activate it. `storage` keeps the server address. The extension requests host access for the server you configure and does not read browsing history or inject scripts into pages.
- The service worker handles saves, so the request can continue after you close the popup. It combines identical requests that are already in flight. Reopening the popup checks the save with the server again, and the server deduplicates URLs.
- After 25 seconds, the extension reports that it could not confirm the save. You can retry safely. A browser shutdown or service worker termination can interrupt a request.
- The popup shows whether you are signed in and links to Curioflow’s sign-in page when needed. Select **Sign out** to end the shared Curioflow session in this browser. Browser cookie settings can prevent the extension from using your session. Network errors, denied permissions, and invalid responses prevent confirmation.
- The extension supports HTTP and HTTPS pages. Browser-internal pages and local `file:` URLs are unsupported.

## Local development

Open `chrome://extensions` and turn on **Developer mode**. Select **Load unpacked** and choose this folder (the one containing `manifest.json`). The extension is ready to load without an npm install or build.

Run these commands from the repository root.

```sh
npm run test:extension
npm run typecheck
npm run lint
```

The automated tests cover save requests and failure handling, URL validation, duplicate in-flight saves, and the popup's success and sign-in flows. Before releasing, load the extension in Chrome and verify first-time permissions, session cookies, saving after closing the popup, browser restarts, and switching servers.

See the [Readwise saving guide](https://docs.readwise.io/reader/docs/saving-content), [Chrome permissions API](https://developer.chrome.com/docs/extensions/reference/api/permissions), and [Chrome extension storage and cookies guide](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies).
