# Music

Empty on purpose (#2161). Battle Stations and Minmei's song (`minmei_song_1`)
were removed; see `CutList.md`. Both slots stay silent until David supplies
replacements: the soundtrack in `SOUNDTRACK` (`src/ui/music.ts`), the cassette
in `CASSETTE_SONG` (`src/ui/cassetteAudio.ts`). `tools/audio/encode-music.ts`
encodes a new song's lossless master here to the `.ogg` and `.m4a` pair.
