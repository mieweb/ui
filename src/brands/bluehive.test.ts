import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { bluehiveBrand } from './bluehive';

const { brand, brandStrong, brandStrongDark } = bluehiveBrand.gradients!;

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = Number.parseInt(color.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first: string, second: string) {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

it.each(['light', 'dark'] as const)(
  'keeps BlueHive error labels readable in %s mode on web and native surfaces',
  (mode) => {
    const colors = bluehiveBrand.colors[mode];
    // The native Material error container uses a 12% tint over the card surface.
    const errorContainer =
      '#' +
      [1, 3, 5]
        .map((i) => {
          const channel = (color: string) =>
            Number.parseInt(color.slice(i, i + 2), 16);
          return Math.round(
            channel(colors.destructive) * 0.12 + channel(colors.card) * 0.88
          )
            .toString(16)
            .padStart(2, '0');
        })
        .join('');
    expect(contrast(colors.foreground, errorContainer)).toBeGreaterThanOrEqual(
      4.5
    );
    for (const color of [
      colors.background,
      colors.card,
      colors.destructiveForeground,
    ]) {
      expect(contrast(colors.destructive, color), color).toBeGreaterThanOrEqual(
        4.5
      );
    }
  }
);

// Automated browser audits skip text over background images, including CSS
// gradients. Check every stop used under normal-sized white text.
describe('BlueHive buttons and portal panels', () => {
  it.each([brand, brandStrong, brandStrongDark])(
    'keeps white labels legible on %s',
    (gradient) => {
      const stops = gradient?.match(/#[0-9a-f]{6}/gi) ?? [];
      expect(stops.length).toBeGreaterThanOrEqual(2);
      for (const color of stops) {
        expect(contrast(color, '#ffffff'), color).toBeGreaterThanOrEqual(4.5);
      }
    }
  );

  it.each(['brands/bluehive.css', 'styles/base.css', 'styles/init.css'])(
    'ships the same gradients in %s',
    (file) => {
      const css = readFileSync('src/' + file, 'utf8').replace(/\s+/g, ' ');
      const backgrounds = Array.from(
        css.matchAll(/--mieweb-gradient-brand(?:-strong)?: ([^;]+);/g),
        (match) => match[1].replace(/\( /g, '(').replace(/ \)/g, ')')
      );
      expect(backgrounds).toEqual([brand, brandStrong, brandStrongDark]);
    }
  );
});
