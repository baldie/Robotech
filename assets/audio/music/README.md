# Music

`minmei_song_1` (`.ogg` and `.m4a`) is Minmei's song, played from the boombox:
`CASSETTE_SONG` in `src/ui/cassetteAudio.ts`. It was out from #2161 to #3472;
`CREDITS.md` says what is known about it.

The soundtrack's slot is empty on purpose (#2161): Battle Stations was removed
(see `CutList.md`), and `SOUNDTRACK` in `src/ui/music.ts` stays silent until
David supplies a replacement. `tools/audio/encode-music.ts` encodes a new
song's lossless master here to the `.ogg` and `.m4a` pair.
