'use client';

export default function Error({ reset }: { reset: () => void }) {
  return <main><p className="eyebrow">Operations / daily review</p><h1>Snapshot could not load.</h1><p className="intro">Operations data is unavailable. Retry loading this page.</p><button onClick={() => reset()}>Try again</button></main>;
}
