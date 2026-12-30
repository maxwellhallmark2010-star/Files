# My TV

A home page for a smart TV browser: your videos, Snake and search.

1. Install Python on a computer that is on the same Wi-Fi as the TV.
2. Copy videos (MP4 works best) into the `videos` folder.
3. In this `tv` folder, run `python -m http.server 8000` (Mac/Linux: `python3`).
4. Find the computer's IP address (Windows: `ipconfig`; Mac: System Settings > Wi-Fi > Details).
5. In the TV's web browser, open `http://THAT-ADDRESS:8000`.

Anyone on the same Wi-Fi can open this folder while the server runs. Press Ctrl+C to stop it.
