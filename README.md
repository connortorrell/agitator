# Agitator

Add a photo of a friend, tap it to get a random filter, then shake your phone to make the filter more intense. Turn on **Face only** (the face button next to +) to cut each photo down to just the face on a black screen.

The app runs entirely in the browser as a PWA. Photos are kept on the device in IndexedDB and never uploaded. Faces are found on the device with MediaPipe; the first time Face only cuts out a face it downloads Google's face model (about 4 MB), so that step needs a connection.

## Development

```sh
npm install
npm run dev
```

Phone motion sensors only work over HTTPS. The dev server uses a self-signed certificate and listens on your local network:

1. Run `npm run dev` and open the `Network:` URL (for example `https://192.168.1.20:5173`) on your phone. The phone must be on the same Wi-Fi.
2. Safari will warn about the certificate. Tap **Show Details → visit this website** to continue.
3. To install it like an app, use **Share → Add to Home Screen**.

Other scripts:

- `npm run typecheck`: type-check with TypeScript
- `npm run build`: type-check and build into `dist/`
- `npm run preview`: serve the production build
