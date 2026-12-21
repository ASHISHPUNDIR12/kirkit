import { randomUUID } from 'expo-crypto';
import { openAccountDatabase } from '../database/open';
import { createCricketRepository, type CricketRepository } from '../cricket/repository';
import { getSession } from './session';

const repositories = new Map<string, Promise<CricketRepository>>();
export function currentRepository() {
  const userId = getSession()?.user.id;
  if (!userId) throw new Error('Sign in to open your saved matches.');
  let repository = repositories.get(userId);
  if (!repository) {
    repository = openAccountDatabase(userId).then(db => createCricketRepository(db, randomUUID));
    repositories.set(userId, repository);
    void repository.catch(() => { repositories.delete(userId); });
  }
  return repository;
}
export async function local<T>(work: (repository: CricketRepository) => Promise<T>): Promise<T> {
  try { return await work(await currentRepository()); }
  catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/SQLITE|database is locked|disk|constraint|sqlite/i.test(message)) {
      throw new Error('Could not access your saved match. Check device storage and try again. The last committed score is kept.');
    }
    throw error;
  }
}
