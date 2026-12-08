export interface PetArtCtx {
  px: (x: number, y: number, color: string, w?: number, h?: number) => void;
  id: string;
  p1: string;
  p1Dk: string;
  p2: string;
  acc: string;
  eye: string;
}

const O = '#100d24';

// 16x16 frames, 3 per sheet, facing right. Rabbit/turtle: 0 idle, 1/2 the two movement poses. Snake: three phases of the body wave.
export function drawRabbitFrame(c: PetArtCtx, ox: number, f: number): void {
  const { p1, p1Dk, p2, acc, eye } = c;
  const lop = c.id === 'lop_bunny';
  // f1 = airborne and stretched, f2 = landing squash
  const up = f === 1 ? -2 : 0;
  const sq = f === 2 ? 1 : 0;
  const stretch = f === 1 ? 1 : 0;
  const px = (x: number, y: number, color: string, w = 1, h = 1) => c.px(ox + x, y + 2, color, w, h);

  // Cotton tail
  px(1, 8 + up + sq, O, 4, 4);
  px(2, 9 + up + sq, p2, 2, 2);
  // Body
  px(3, 7 + up + sq, O, 8, 6 - sq);
  px(4, 8 + up + sq, p1, 6, 4 - sq);
  px(6, 10 + up, p2, 4, 1);
  // Haunch
  px(4, 9 + up + sq, p1Dk, 3, 2);
  // Ears first so the head overlaps their base
  if (!lop) {
    px(8, -2 + up + sq, O, 4, 6);
    px(9, -1 + up + sq, p1, 2, 4);
    px(9, 0 + up + sq, p2, 1, 2);
    px(11, -2 + up + sq, O, 4, 6);
    px(12, -1 + up + sq, p1, 2, 4);
    px(12, 0 + up + sq, p2, 1, 2);
  }
  // Head
  px(8, 3 + up + sq, O, 7, 6);
  px(9, 4 + up + sq, p1, 5, 4);
  px(11, 5 + up + sq, eye, 1, 1);
  px(13, 6 + up + sq, '#f49ac1', 1, 1);
  px(10, 7 + up + sq, p2, 3, 1);
  if (c.id === 'cocoa_bunny') px(9, 4 + up + sq, acc, 1, 2);
  if (lop) {
    // Floppy ears hang down over the sides of the head
    px(8, 4 + up + sq, O, 3, 6);
    px(9, 5 + up + sq, p1Dk, 1, 4);
    px(10, 3 + up + sq, O, 3, 2);
    px(10, 4 + up + sq, p1Dk, 2, 1);
  }
  // Paws: reaching out in the air, flat when landing
  const fy = 11 + (f === 1 ? -1 : 0);
  px(10 + stretch + sq, fy, O, 4, 2);
  px(11 + stretch + sq, fy, p2, 2, 1);
  px(3 - stretch, fy, O, 5, 2);
  px(4 - stretch, fy, p2, 3, 1);
}

export function drawTurtleFrame(c: PetArtCtx, ox: number, f: number): void {
  const { p1, p1Dk, p2, acc, eye } = c;
  const px = (x: number, y: number, color: string, w = 1, h = 1) => c.px(ox + x, y, color, w, h);
  const stepA = f === 1 ? 1 : 0;
  const stepB = f === 2 ? 1 : 0;
  // Tail
  px(0, 11, O, 3, 2);
  px(1, 11, p2, 1, 1);
  // Shell dome
  px(2, 5, O, 9, 8);
  px(3, 6, p1, 7, 5);
  px(4, 5, p1, 5, 1);
  px(3, 10, p1Dk, 7, 2);
  // Shell plates
  px(6, 6, acc, 1, 4);
  px(4, 7, acc, 5, 1);
  px(4, 9, acc, 5, 1);
  // Head, stretching further out when stepping
  const head = f === 0 ? 0 : 1;
  px(10 + head, 7, O, 5, 5);
  px(11 + head, 8, p2, 3, 3);
  px(12 + head, 8, eye, 1, 1);
  // Stubby legs
  px(3 + stepA, 12, O, 3, 2);
  px(4 + stepA, 12, p2, 1, 1);
  px(8 - stepB, 12, O, 3, 2);
  px(9 - stepB, 12, p2, 1, 1);
}

export function drawSnakeFrame(c: PetArtCtx, ox: number, f: number): void {
  const { p1, p1Dk, p2, acc, eye } = c;
  const px = (x: number, y: number, color: string, w = 1, h = 1) => c.px(ox + x, y, color, w, h);
  const phase = (f * Math.PI * 2) / 3;
  const segs = 9;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < segs; i++) {
    pts.push({ x: 1 + i, y: 8 + Math.round(2 * Math.sin(phase + i * 0.95)) });
  }
  const thick = (i: number) => (i < 2 ? 2 : 3);
  pts.forEach((p, i) => px(p.x - 1, p.y - 1, O, thick(i) + 2, thick(i) + 2));
  pts.forEach((p, i) => {
    const t = thick(i);
    px(p.x, p.y, i % 2 === 0 ? p1 : p1Dk, t, t);
    if (t === 3) px(p.x, p.y + 2, p2, 3, 1);
    if (i % 3 === 1 && t === 3) px(p.x + 1, p.y, acc, 1, 1);
  });
  // Head
  const h = pts[segs - 1];
  px(h.x - 1, h.y - 2, O, 6, 6);
  px(h.x, h.y - 1, p1, 4, 4);
  px(h.x + 2, h.y - 1, eye, 1, 1);
  px(h.x, h.y + 2, p2, 4, 1);
  // Flickering tongue
  if (f !== 1) {
    px(h.x + 5, h.y + 1, '#ef4444', 2, 1);
    if (f === 2) px(h.x + 6, h.y, '#ef4444', 1, 1);
  }
}
