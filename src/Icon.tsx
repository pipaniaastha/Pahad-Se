import { useEffect, useRef } from 'react';

// Tiny pixel pictures for the boxes below the scene. 12 x 12, drawn by hand.
const INK: Record<string, string> = { k: '#26283b', w: '#ffffff', b: '#5b97d0', c: '#cfe3f5', r: '#d8483e', y: '#ffb728', g: '#2f6b5c', o: '#7c4b31', t: '#f3d9a4', s: '#9aa3b5' };
const ART = {
  up: ['.......rrr..', '.......rrrr.', '.......rrr..', '.......k....', '......wkw...', '.....wwwww..', '....bwwwwwb.', '...bbbwwbbb.', '..bbbbbbbbbb', '.bbbbbbbbbbb', 'bbbbbbbbbbbb', '............'],
  back: ['.........s..', '........oo..', '.....ww.oo..', '....wwwwoo..', '...wwwwwww..', '..wwwwwwwww.', '.wwwwwwwwwww', '..ooooooooo.', '..oyyooyyoo.', '..oyyokkooo.', '..ooookkooo.', '............'],
  police: ['............', '....kkkk....', '..kkkkkkkk..', '.kkkkyykkkk.', '.kkkyyyykkk.', '.kkkkyykkkk.', '..kkkkkkkk..', '..bbbbbbbb..', '.kkkkkkkkkk.', 'kkkkkkkkkkkk', '............', '............'],
  snow: ['.....bb.....', '..b..bb..b..', '...b.bb.b...', '....bbbb....', '.b...bb...b.', 'bbbbbbbbbbbb', 'bbbbbbbbbbbb', '.b...bb...b.', '....bbbb....', '...b.bb.b...', '..b..bb..b..', '.....bb.....'],
  rush: ['............', '...yyyy.....', '..ywwwwy....', '.yyyyyyyyy..', '.kkyyyykky..', '..k.....k...', '............', '....rrrr....', '...rwwwwr...', '..rrrrrrrrr.', '..kkrrrrkkr.', '...k.....k..'],
  phone: ['............', '.kkk........', '.kkkk.......', '.kkkk.......', '.kkk........', '..kkk.......', '...kkk..kk..', '....kkkkkkk.', '.....kkkkkk.', '......kkkk..', '............', '............'],
  pack: ['....oooo....', '....o..o....', '..gggggggg..', '.gggggggggg.', '.gggggggggg.', '.gkkkkkkkkg.', '.gggyyyyggg.', '.gggyyyyggg.', '.gggggggggg.', '.gggggggggg.', '..gggggggg..', '............'],
  paper: ['............', '..tttttttt..', '..tkkkkkkt..', '..tttttttt..', '..tkkkkktt..', '..tttttttt..', '..tkkkkkkt..', '..tttttttt..', '..tkkkkttt..', '..tttttttt..', '..tttttttt..', '............'],
  lamp: ['.....kk.....', '....k..k....', '...kkkkkk...', '...kyyyyk...', '..kyywwyyk..', '..kyywwyyk..', '..kyywwyyk..', '..kyyyyyyk..', '...kyyyyk...', '...kkkkkk...', '..kkkkkkkk..', '............'],
  cold: ['.....kk.....', '....kwwk....', '....kwwk.yy.', '....kwrk....', '....kwrk.yy.', '....kwrk....', '....kwrk.yy.', '...kwrrwk...', '..kwrrrrwk..', '..kwrrrrwk..', '...kwwwwk...', '....kkkk....'],
  flag: ['............', '..kkrrrrr...', '..kkrrrrrrr.', '..kkrrrrr...', '..kk........', '..kk........', '..kk........', '..kk........', '..kk........', '.kkkk.......', 'wwwwwwwwwwww', 'cccccccccccc'],
  clock: ['............', '...kkkkkk...', '..kwwwwwwk..', '.kwwwkwwwwk.', '.kwwwkwwwwk.', '.kwwwkwwwwk.', '.kwwwkkkwwk.', '.kwwwwwwwwk.', '.kwwwwwwwwk.', '..kwwwwwwk..', '...kkkkkk...', '............'],
  dry: ['.....y......', '.y...y...y..', '..y.....y...', '....yyy.....', '...yyyyy....', 'yy.yyyyy.yy.', '...yyyyy....', '....yyy.....', '..y.....y...', '.y...y...y..', '.....y......', '............'],
  night: ['............', '....yyy.....', '...yyy......', '..yyy.......', '..yyy.......', '..yyy....y..', '..yyyy..yy..', '...yyyyyyy..', '....yyyyy...', '............', '............', '............'],
  rain: ['............', '....kkk.....', '...kwwwkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kkkkkkkkkk.', '............', '..b..b..b...', '..b..b..b...', '............', '....b..b....', '....b..b....'],
  light: ['............', '....kkk.....', '...kwwwkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kkkkkkkkkk.', '............', '............', '.....bb.....', '.....bb.....', '............', '............'],
  steady: ['............', '....kkk.....', '...kwwwkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kkkkkkkkkk.', '............', '..bb....bb..', '..bb....bb..', '............', '.....bb.....', '.....bb.....'],
  heavy: ['............', '....kkk.....', '...kwwwkk...', '..kwwwwwwk..', '.kwwwwwwwwk.', '.kkkkkkkkkk.', '.bb..bb..bb.', '.bb..bb..bb.', '............', '...bb..bb...', '...bb..bb...', '............'],
  car: ['............', '............', '....rrrrr...', '...rwwrwwr..', '..rwwwrwwwr.', '.rrrrrrrrrr.', 'rrrrrrrrrrry', 'rrkkrrrrkkrr', '..kk....kk..', '............', '............', '............'],
};
export type IconName = keyof typeof ART;

export function Icon({ name }: { name: IconName }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext('2d')!;
    c.clearRect(0, 0, 12, 12);
    ART[name].forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { c.fillStyle = INK[ch]; c.fillRect(x, y, 1, 1); } }));
  }, [name]);
  return <canvas ref={ref} className="icon" width={12} height={12} aria-hidden="true" />;
}
