Put game music files here. Vite copies this folder into `dist`, and Capacitor
packages `dist` into the Android APK.

Recommended paths:
- `public/music/bgm/<track-name>.mp3` for looping background music
- `public/music/stingers/<track-name>.mp3` for short event or transition music

Use root-relative URLs in the app, for example:
- `/music/bgm/lifeboat-main.mp3`
- `/music/stingers/death-hit.mp3`

Prefer lowercase kebab-case filenames without spaces. MP3 is the safest default
for Android WebView and desktop browsers.
