/// <reference types="vite/client" />

// The simulated directory serves these bytes after checking the photo grant.
const portraits = import.meta.glob<string>('./portraits/protected/*.jpg', {
  eager: true,
  import: 'default',
  query: '?inline',
});

export function protectedPortraitForFixture(id: string): string | undefined {
  return portraits[`./portraits/protected/${id}.jpg`];
}
