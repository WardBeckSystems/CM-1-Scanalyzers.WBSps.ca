// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/**
 * Guitar chord theory, pure functions (no DOM (Document Object Model)): the page (app.js) draws what
 * these return and the tests (test/chords.test.js) hold them.
 *
 *   parseChord('Am7/G')         → { root, quality, bass, ... } or null
 *   chordTones(chord)           → pitch classes with their degree names
 *   voicings(chord, bassPc)     → playable EADGBE shapes, best first
 *   inversionBasses(chord)      → [{ n, label, pc }] root, 1st, 2nd, 3rd…
 *   identify(frets)             → what the chord under the fingers could be
 *   tabColumn / tabSheet        → plain-text tab
 *
 * A shape is six frets, low E to high E: a number (0 = open) or null (muted).
 */

/** Standard tuning, low to high, as MIDI (Musical Instrument Digital Interface) note numbers: E2 A2 D3 G3 B3 E4. */
export const TUNING = [40, 45, 50, 55, 59, 64];
export const STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The twelve roots the picker offers, in the spelling a guitarist reads. */
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/**
 * Chord qualities. `iv` is in stacking order (root, third, fifth, seventh,
 * extension) — that order is what an inversion counts: 1st = iv[1] in the bass.
 * `deg` names each interval for the dot labels. `opt` = tones a voicing may drop.
 */
export const QUALITIES = [
    { suffix: '',      name: 'major',            iv: [0, 4, 7],         deg: ['R', '3', '5'] },
    { suffix: 'm',     name: 'minor',            iv: [0, 3, 7],         deg: ['R', 'b3', '5'] },
    { suffix: '7',     name: 'dominant 7th',     iv: [0, 4, 7, 10],     deg: ['R', '3', '5', 'b7'], opt: [7] },
    { suffix: 'maj7',  name: 'major 7th',        iv: [0, 4, 7, 11],     deg: ['R', '3', '5', '7'], opt: [7] },
    { suffix: 'm7',    name: 'minor 7th',        iv: [0, 3, 7, 10],     deg: ['R', 'b3', '5', 'b7'], opt: [7] },
    { suffix: 'sus4',  name: 'suspended 4th',    iv: [0, 5, 7],         deg: ['R', '4', '5'] },
    { suffix: 'sus2',  name: 'suspended 2nd',    iv: [0, 2, 7],         deg: ['R', '2', '5'] },
    { suffix: '5',     name: 'power chord',      iv: [0, 7],            deg: ['R', '5'] },
    { suffix: '6',     name: 'major 6th',        iv: [0, 4, 7, 9],      deg: ['R', '3', '5', '6'], opt: [7] },
    { suffix: 'm6',    name: 'minor 6th',        iv: [0, 3, 7, 9],      deg: ['R', 'b3', '5', '6'], opt: [7] },
    { suffix: 'add9',  name: 'added 9th',        iv: [0, 4, 7, 2],      deg: ['R', '3', '5', '9'], opt: [7] },
    { suffix: 'madd9', name: 'minor added 9th',  iv: [0, 3, 7, 2],      deg: ['R', 'b3', '5', '9'], opt: [7] },
    { suffix: '7sus4', name: '7th suspended 4th', iv: [0, 5, 7, 10],    deg: ['R', '4', '5', 'b7'], opt: [7] },
    { suffix: 'dim',   name: 'diminished',       iv: [0, 3, 6],         deg: ['R', 'b3', 'b5'] },
    { suffix: 'aug',   name: 'augmented',        iv: [0, 4, 8],         deg: ['R', '3', '#5'] },
    { suffix: 'm7b5',  name: 'half-diminished',  iv: [0, 3, 6, 10],     deg: ['R', 'b3', 'b5', 'b7'] },
    { suffix: 'dim7',  name: 'diminished 7th',   iv: [0, 3, 6, 9],      deg: ['R', 'b3', 'b5', 'bb7'] },
    { suffix: 'mMaj7', name: 'minor-major 7th',  iv: [0, 3, 7, 11],     deg: ['R', 'b3', '5', '7'], opt: [7] },
    { suffix: '9',     name: 'dominant 9th',     iv: [0, 4, 7, 10, 2],  deg: ['R', '3', '5', 'b7', '9'], opt: [7] },
    { suffix: 'maj9',  name: 'major 9th',        iv: [0, 4, 7, 11, 2],  deg: ['R', '3', '5', '7', '9'], opt: [7] },
    { suffix: 'm9',    name: 'minor 9th',        iv: [0, 3, 7, 10, 2],  deg: ['R', 'b3', '5', 'b7', '9'], opt: [7] },
    { suffix: '6/9',   name: 'six-nine',         iv: [0, 4, 7, 9, 2],   deg: ['R', '3', '5', '6', '9'], opt: [7] },
    // Tune of Day's 11th: 1-5-b7-9-11, the third left out.
    { suffix: '11',    name: 'dominant 11th',    iv: [0, 7, 10, 2, 5],  deg: ['R', '5', 'b7', '9', '11'], opt: [7] }
];

/** Other spellings people (and Tune of Day) write, folded onto the table's suffixes. */
const ALIASES = {
    'M': '', 'maj': '', 'major': '', 'min': 'm', 'mi': 'm', '-': 'm', 'minor': 'm',
    'M7': 'maj7', 'Maj7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'ma7': 'maj7',
    'min7': 'm7', '-7': 'm7', 'mi7': 'm7', 'dom7': '7',
    '°': 'dim', 'o': 'dim', '°7': 'dim7', 'o7': 'dim7', 'ø': 'm7b5', 'ø7': 'm7b5', 'm7♭5': 'm7b5', 'min7b5': 'm7b5',
    '+': 'aug', '#5': 'aug', 'sus': 'sus4', '7sus': '7sus4', 'add2': 'add9', '2': 'sus2', '4': 'sus4',
    '69': '6/9', 'M9': 'maj9', 'min9': 'm9', 'mmaj7': 'mMaj7', 'm(maj7)': 'mMaj7', 'mM7': 'mMaj7',
    'min6': 'm6', 'madd2': 'madd9'
};

const wrapOctave = (semitones) => ((semitones % 12) + 12) % 12;

/** `C#` / `Db` / `B♭` → pitch class, or null. */
export function notePc(name) {
    const match = /^([A-Ga-g])([#♯b♭]*)$/.exec(String(name || '').trim());
    if (!match) return null;
    let pc = LETTER_PC[match[1].toUpperCase()];
    for (const accidental of match[2]) pc += (accidental === '#' || accidental === '♯') ? 1 : -1;
    return wrapOctave(pc);
}

/** Flats for roots spelled with b and for F, Bb, Eb… keys; sharps otherwise. */
export function prefersFlats(rootName) {
    return /[b♭]/.test(rootName) || rootName === 'F' || rootName === 'Dm' || rootName === 'Gm';
}

export function pcName(pc, flats = false) {
    return (flats ? FLATS : SHARPS)[wrapOctave(pc)];
}

/**
 * 'Am7', 'F#m7b5', 'Cmaj9', 'Bb6/9', 'D/F#', 'G°7' → a chord, or null when the
 * name is not one this table knows.
 */
export function parseChord(text) {
    const cleaned = String(text || '').trim().replace(/♭/g, 'b').replace(/♯/g, '#');
    const match = /^([A-G](?:#|b)?)(.*)$/.exec(cleaned);
    if (!match) return null;
    let rest = match[2].trim();
    let bassName = null;
    // A slash bass names a note; the slash inside '6/9' does not, so it stays.
    const slash = /^(.*)\/([A-G](?:#|b)?)$/.exec(rest);
    if (slash) { rest = slash[1]; bassName = slash[2]; }
    const suffix = Object.prototype.hasOwnProperty.call(ALIASES, rest) ? ALIASES[rest] : rest;
    const quality = QUALITIES.find(candidate => candidate.suffix === suffix);
    if (!quality) return null;
    return makeChord(match[1], quality, bassName);
}

/** A chord from a root spelling, a QUALITIES row (or its suffix) and an optional bass. */
export function makeChord(rootName, quality, bassName = null) {
    const row = typeof quality === 'string' ? QUALITIES.find(candidate => candidate.suffix === quality) : quality;
    const rootPc = notePc(rootName);
    if (!row || rootPc === null) return null;
    const flats = prefersFlats(rootName);
    const bassPc = bassName === null || bassName === undefined ? null : notePc(bassName);
    const chord = {
        root: rootName, rootPc, quality: row, flats,
        bassPc: bassPc === null ? rootPc : bassPc,
        tones: row.iv.map((iv, toneIndex) => ({ pc: wrapOctave(rootPc + iv), deg: row.deg[toneIndex], iv }))
    };
    chord.name = chordName(chord);
    return chord;
}

/** 'Am', 'Am/C' — the slash only when the bass is not the root. */
export function chordName(chord, bassPc = chord.bassPc) {
    const base = chord.root + chord.quality.suffix;
    return bassPc === chord.rootPc ? base : `${base}/${pcName(bassPc, chord.flats)}`;
}

/** The degree a pitch class plays in this chord ('R', 'b3', '5'…), or ''. */
export function degreeOf(chord, pc) {
    const tone = chord.tones.find(candidate => candidate.pc === wrapOctave(pc));
    return tone ? tone.deg : '';
}

const ORDINALS = ['Root position', '1st inversion', '2nd inversion', '3rd inversion', '4th inversion'];

/** Each inversion the chord has: n = 0 root position, 1 = third in the bass… (`n` is the inversion number). */
export function inversionBasses(chord) {
    return chord.tones.map((tone, inversion) => ({ n: inversion, label: ORDINALS[inversion] || `${inversion}th inversion`, short: inversion === 0 ? 'Root' : ORDINALS[inversion].split(' ')[0], pc: tone.pc, deg: tone.deg }));
}

/** Which inversion a bass note makes (0…), or -1 when the bass is not a chord tone. */
export function inversionOf(chord, bassPc) {
    return chord.tones.findIndex(tone => tone.pc === wrapOctave(bassPc));
}

export function inversionLabel(chord, bassPc) {
    const inversion = inversionOf(chord, bassPc);
    return inversion < 0 ? `${pcName(bassPc, chord.flats)} in the bass` : (ORDINALS[inversion] || `${inversion}th inversion`);
}

/** The sounding MIDI notes of a shape, low to high (muted strings left out). */
export function shapeNotes(frets) {
    return frets.map((fret, stringIndex) => fret === null || fret === undefined ? null : TUNING[stringIndex] + fret).filter(note => note !== null);
}

/** Fretting fingers a shape needs, counting a barre at its lowest fret as one. */
export function fingering(frets) {
    const fretted = frets.map((fret, stringIndex) => ({ fret, stringIndex })).filter(entry => entry.fret !== null && entry.fret > 0);
    if (!fretted.length) return { fingers: 0, barre: null };
    const low = Math.min(...fretted.map(entry => entry.fret));
    const atLow = fretted.filter(entry => entry.fret === low);
    if (fretted.length <= 4 && atLow.length < 2) return { fingers: fretted.length, barre: null };
    if (atLow.length >= 2) {
        // A barre at `low` from its lowest string up to the top string it covers;
        // every sounding string under it must be at or above the barre fret.
        const from = atLow[0].stringIndex, to = atLow[atLow.length - 1].stringIndex;
        let ok = true;
        for (let stringIndex = from; stringIndex <= to; stringIndex++) if (frets[stringIndex] === 0) ok = false;
        if (ok) {
            const above = fretted.filter(entry => entry.fret > low).length;
            const asBarre = 1 + above;
            if (fretted.length <= 4 && fretted.length <= asBarre) return { fingers: fretted.length, barre: null };
            return { fingers: asBarre, barre: { fret: low, from, to } };
        }
    }
    return { fingers: fretted.length, barre: null };
}

/**
 * Every playable shape of `chord` with `bassPc` as its lowest note, best first.
 * Playable: fretted notes within four frets, at most four fingers (a barre is
 * one), at least four strings sounding (three for a two-note power chord), each
 * chord tone present (an optional perfect fifth may be dropped), muted strings
 * only from the low side plus at most one more.
 */
export function voicings(chord, bassPc = chord.bassPc, { maxFret: highestFret = 15, span = 3, limit = 40 } = {}) {
    const pcs = new Set(chord.tones.map(tone => tone.pc));
    const optional = new Set((chord.quality.opt || []).map(iv => wrapOctave(chord.rootPc + iv)));
    const required = [...pcs].filter(pc => !optional.has(pc));
    const fewestStrings = chord.tones.length <= 2 ? 2 : 4;
    const found = new Map();

    for (let base = 0; base <= highestFret - span; base++) {
        const lowFret = Math.max(1, base), highFret = base + span;
        const options = TUNING.map((open) => {
            const choices = [null];
            if (pcs.has(wrapOctave(open))) choices.push(0);
            for (let fret = lowFret; fret <= highFret; fret++) if (pcs.has(wrapOctave(open + fret))) choices.push(fret);
            return choices;
        });
        const frets = new Array(6);
        const walk = (stringIndex) => {
            if (stringIndex === 6) { consider(frets.slice()); return; }
            for (const option of options[stringIndex]) { frets[stringIndex] = option; walk(stringIndex + 1); }
        };
        walk(0);
    }

    function consider(frets) {
        const sounding = frets.filter(fret => fret !== null).length;
        if (sounding < fewestStrings) return;
        const first = frets.findIndex(fret => fret !== null);
        if (wrapOctave(TUNING[first] + frets[first]) !== wrapOctave(bassPc)) return;
        // Mutes: the low-side run is free; anything above the bass costs.
        const innerMutes = frets.slice(first).filter(fret => fret === null).length;
        if (innerMutes > 1) return;
        const fretted = frets.filter(fret => fret !== null && fret > 0);
        if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > span) return;
        const have = new Set(frets.map((fret, stringIndex) => fret === null ? null : wrapOctave(TUNING[stringIndex] + fret)).filter(pitchClass => pitchClass !== null));
        if (!required.every(pc => have.has(pc))) return;
        const { fingers, barre } = fingering(frets);
        if (fingers > 4) return;
        const key = frets.map(fret => fret === null ? 'x' : fret).join(',');
        if (found.has(key)) return;
        const low = fretted.length ? Math.min(...fretted) : 0;
        const opens = frets.filter(fret => fret === 0).length;
        const missing = [...pcs].filter(pc => !have.has(pc)).length;
        const topMuted = frets[5] === null ? 1 : 0;
        // Lower is better: near the nut, many strings, few fingers, open strings,
        // no muted string in the middle, every chord tone present.
        const score = low * 0.9 + fingers * 0.8 + (barre ? 1.5 : 0) - sounding * 0.7 - opens * 0.4
            + innerMutes * 3 + topMuted * 2 + missing * 1.5
            // Ties: the tighter hand, then the lower frets.
            + (fretted.length ? (Math.max(...fretted) - low) * 0.3 : 0)
            + fretted.reduce((total, fret) => total + fret, 0) * 0.05;
        found.set(key, { frets, score, fingers, barre, position: low });
    }

    return [...found.values()].sort((first, second) => first.score - second.score || first.position - second.position).slice(0, limit);
}

/** The first fret a five-fret diagram should show so the whole shape fits. */
export function windowStart(frets, rows = 5) {
    const fretted = frets.filter(fret => fret !== null && fret > 0);
    if (!fretted.length) return 1;
    const highFret = Math.max(...fretted), lowFret = Math.min(...fretted);
    if (highFret <= rows) return 1;
    return lowFret;
}

/**
 * What a shape could be: every reading of its notes as a chord in the table,
 * best first. The lowest note decides root position, inversion or slash bass.
 */
export function identify(frets, options = {}) {
    return identifyNotes(frets.map((fret, stringIndex) => fret === null || fret === undefined ? null : TUNING[stringIndex] + fret), options);
}

/** The same reading for MIDI notes (Tune of Day's chord): the lowest is the bass. */
export function identifyNotes(notes, { flats = null } = {}) {
    const sounding = notes.filter(note => note !== null && note !== undefined).sort((first, second) => first - second);
    if (sounding.length < 2) return [];
    const bassPc = wrapOctave(sounding[0]);
    const have = new Set(sounding.map(wrapOctave));
    const out = [];
    const tryReadings = (pcs, slashPenalty) => {
        for (const rootPc of pcs) {
            for (let qualityIndex = 0; qualityIndex < QUALITIES.length; qualityIndex++) {
                const quality = QUALITIES[qualityIndex];
                const tones = quality.iv.map(iv => wrapOctave(rootPc + iv));
                const toneSet = new Set(tones);
                if (![...pcs].every(pc => toneSet.has(pc))) continue;
                const missing = tones.filter(pc => !pcs.has(pc));
                const optional = new Set((quality.opt || []).map(iv => wrapOctave(rootPc + iv)));
                if (missing.some(pc => !optional.has(pc))) continue;
                if (!missing.length && toneSet.size !== pcs.size) continue;
                const useFlats = flats === null ? false : flats;
                const rootName = useFlats ? FLATS[rootPc] : ROOTS[rootPc];
                const chord = makeChord(rootName, quality, pcName(bassPc, prefersFlats(rootName)));
                const inversion = inversionOf(chord, bassPc);
                const score = qualityIndex * 0.15 + missing.length * 2 + (inversion > 0 ? 1 + inversion * 0.3 : 0) + slashPenalty;
                out.push({ chord, name: chord.name, inversion: inversionLabel(chord, bassPc), omitted: missing.map(pc => degreeOf(chord, pc)), score });
            }
        }
    };
    tryReadings(have, 0);
    // Nothing fits all the notes: read the upper notes as a chord over a foreign bass.
    if (!out.length && have.size > 2) {
        const upper = new Set([...have].filter(pc => pc !== bassPc));
        if (sounding.slice(1).some(note => wrapOctave(note) === bassPc)) upper.add(bassPc);
        tryReadings(upper, 4);
    }
    const seen = new Set();
    return out.sort((first, second) => first.score - second.score).filter(reading => !seen.has(reading.name) && seen.add(reading.name));
}

/** '0 2 2 1 0 x' style compact shape, low E first: 'x02210'. Frets ≥ 10 get dashes. */
export function shapeCode(frets) {
    const wide = frets.some(fret => fret !== null && fret >= 10);
    return frets.map(fret => fret === null ? 'x' : String(fret)).join(wide ? '-' : '');
}

/** Note names a shape sounds, low to high, one per string ('' for muted). */
export function shapeNoteNames(frets, flats = false) {
    return frets.map((fret, stringIndex) => fret === null ? '' : pcName(TUNING[stringIndex] + fret, flats));
}

/**
 * Plain-text tab for a list of { name, frets } columns, high e on top as tab is
 * read: a name line, then e B G D A E.
 */
export function tabSheet(columns) {
    if (!columns.length) return '';
    const cells = columns.map(column => {
        const marks = column.frets.map(fret => fret === null ? 'x' : String(fret));
        const cellWidth = Math.max(column.name.length, ...marks.map(mark => mark.length)) + 2;
        return { name: column.name, marks, cellWidth };
    });
    const nameLine = '  ' + cells.map(cell => (' ' + cell.name).padEnd(cell.cellWidth + 1, ' ')).join('');
    const lines = [nameLine.trimEnd()];
    for (let stringIndex = 5; stringIndex >= 0; stringIndex--) {
        const label = STRING_NAMES[stringIndex];
        lines.push(label + '|' + cells.map(cell => ('-' + cell.marks[stringIndex]).padEnd(cell.cellWidth, '-') + '-').join('') + '|');
    }
    return lines.join('\n');
}
