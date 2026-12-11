# Nour TV

Nour TV is a Samsung Tizen IPTV player for playlists that the user adds themselves.

**Nour TV does not provide channels, subscriptions, or content.** The app only displays channels, movies, and series from an M3U playlist or Xtream server that the user enters.

## Features

- Live TV, Sport, Kids, News, Movies, Series, TV Guide, Favorites, and Recordings
- Arabic interface with remote-control navigation
- Add a server from a phone by QR code and pairing code
- Encrypted QR backup and restore
- Programme guide, catch-up, reminders, and continue watching where the user's server supports them
- +18 channels hidden by default

## Install

Install the `.wgt` from the latest GitHub Release with Apps2Samsung or another Samsung Tizen installer. Developer Mode must be enabled on the TV for sideloading.

## Build

The app is a plain HTML/CSS/JavaScript Tizen web app. Package `app/` as a signed `.wgt` with Tizen Studio or the Apps2Samsung builder.

## Trial and activation

Nour TV includes a 30-day free trial. After the trial, the app requires an activation code, which is verified against the developer's activation server. The app provides no channels, subscriptions, or content. Activation is paid, with introductory pricing for the first 1000 subscribers: 2.50/year or 4.99 lifetime, per TV.

## Privacy

To manage the trial and activation, the app sends the TV's device identifier to the developer's activation server, where it is stored only as a hash. The app also counts each installation once with an anonymous counter increment; no device identifier is sent to the counter.

## License

MIT
