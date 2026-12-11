/// <reference types="vite/client" />

const portraits = import.meta.glob<string>('./portraits/directory/*.jpg', {
  eager: true,
  import: 'default',
  query: '?url',
});

export function portraitForFixture(id: string): string | undefined {
  return portraits[`./portraits/directory/${id}.jpg`];
}
