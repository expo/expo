import { blur, BlurRadiusSpec } from '../jetpack-compose/modifiers';

describe(blur, () => {
  it('rejects a gradient with fewer than 2 stops', () => {
    expect(() => blur(BlurRadiusSpec.verticalGradient([{ fraction: 0, radius: 16 }]))).toThrow(
      'BlurRadiusSpec.verticalGradient received 1 stop'
    );
  });

  it('rejects a gradient with more than 16 stops', () => {
    const stops = Array.from({ length: 17 }, (_, i) => ({ fraction: i / 16, radius: 8 }));
    expect(() => blur(BlurRadiusSpec.horizontalGradient(stops))).toThrow(
      'BlurRadiusSpec.horizontalGradient received 17 stops'
    );
  });

  it('rejects a negative radius', () => {
    expect(() => blur(BlurRadiusSpec.uniform(-4))).toThrow(
      'BlurRadiusSpec.uniform received a negative radius (-4)'
    );
    expect(() => blur(BlurRadiusSpec.radialGradient(0, -8))).toThrow(
      'BlurRadiusSpec.radialGradient received a negative radius (-8)'
    );
  });

  it('rejects a fallOffRadius that is not positive', () => {
    expect(() => blur(BlurRadiusSpec.radialGradient(0, 16, undefined, 0))).toThrow(
      'BlurRadiusSpec.radialGradient received a fallOffRadius of 0'
    );
  });
});
