// Compatibility facade: screens keep their current imports during the migration.
// Scoring uses SQLite. Authentication and optional scorebook publishing use HTTP.
export * from './localCricket';
export { API_URL, startGoogle, finishGoogle, logout, getHealth } from './authApi';

export * from './cloudCricket';
