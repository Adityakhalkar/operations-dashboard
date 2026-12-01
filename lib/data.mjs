import source from '../public/service-usage.json' with { type: 'json' };
import { summarize } from './metrics.mjs';

export const summary = summarize(source);
export const serviceNames = [...new Set(source.map(row => row.service))].sort();
export const availableDates = { from: source.map(row => row.date).sort()[0], to: source.map(row => row.date).sort().at(-1) };
export function getSummary(options = {}) { return summarize(source, options); }
