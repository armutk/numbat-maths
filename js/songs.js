// Melody only. Semitones from middle C and beats per tap, simplified for beginners.
const phrase = (...notes) => notes.map((n) => Array.isArray(n) ? n : [n, 1]);

// Ah vous dirai-je, maman. Mozart K. 265, opening theme, Breitkopf & Härtel 1872.
const star = phrase(0, 0, 7, 7, 9, 9, [7, 2], 5, 5, 4, 4, 2, 2, [0, 2]);
const middle = phrase(7, 7, 5, 5, 4, 4, [2, 2]);
export const songs = [
  { title: 'Twinkle Twinkle', notes: [...star, ...middle, ...middle, ...star] },
  // M. J. Hill, Good-morning to All, Song Stories for the Kindergarten (1893).
  // Transpose to F and divide each pickup into two taps.
  {
    title: 'Happy Birthday',
    notes: phrase(
      [0, .5],
      [0, .5],
      2,
      0,
      5,
      [4, 2],
      [0, .5],
      [0, .5],
      2,
      0,
      7,
      [5, 2],
      [0, .5],
      [0, .5],
      12,
      9,
      5,
      4,
      2,
      [10, .5],
      [10, .5],
      9,
      5,
      7,
      [5, 2],
    ),
  },
  // Traditional melody, Carmina Collegensia (Waite, 1868), p. 153.
  {
    title: 'Mary Had a Little Lamb',
    notes: phrase(
      4,
      2,
      0,
      2,
      4,
      4,
      [4, 2],
      2,
      2,
      [2, 2],
      4,
      7,
      [7, 2],
      4,
      2,
      0,
      2,
      4,
      4,
      4,
      4,
      2,
      2,
      4,
      2,
      [0, 4],
    ),
  },
];
