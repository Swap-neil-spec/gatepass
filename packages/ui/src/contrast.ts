/** Linear sRGB from OKLCH, then WCAG contrast. */
export function oklchToLinear(l: number, c: number, h: number): [number, number, number] {
  const hue = (h * Math.PI) / 180;
  const a = c * Math.cos(hue);
  const b = c * Math.sin(hue);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ ** 3;
  const m3 = m_ ** 3;
  const s3 = s_ ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

function luminance(linear: [number, number, number]): number {
  const channel = (value: number) => Math.min(1, Math.max(0, value));
  return 0.2126 * channel(linear[0]) + 0.7152 * channel(linear[1]) + 0.0722 * channel(linear[2]);
}

export function contrastRatio(
  fg: { l: number; c: number; h: number },
  bg: { l: number; c: number; h: number },
): number {
  const left = luminance(oklchToLinear(fg.l, fg.c, fg.h));
  const right = luminance(oklchToLinear(bg.l, bg.c, bg.h));
  const hi = Math.max(left, right);
  const lo = Math.min(left, right);
  return (hi + 0.05) / (lo + 0.05);
}
