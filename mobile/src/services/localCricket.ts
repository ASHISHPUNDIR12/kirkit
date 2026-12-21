import { randomUUID } from 'expo-crypto';
import type { CreateMatchInput, Delivery, ExtraEventType, StartMatchInput } from '../types/api';
import type { CorrectionAction, ScoringAction } from '../cricket/models';
import { authRequest } from './authApi';
import { local } from './cricketRepository';
import { schedulePublicationSync } from './cloudCricket';

const perform = async (id: string, action: ScoringAction | { kind: 'UNDO' } | CorrectionAction, revision?: number) => {
  const score = await local(repo => repo.perform(id, action, { requestId: randomUUID(), revision }));
  schedulePublicationSync();
  return score;
};
export const getMatchPage = (filter: 'all' | 'active' | 'completed', after?: { createdAt: string; id: string }) => local(repo => repo.getMatchPage(filter, after));
export const getMatches = () => local(repo => repo.getMatches());
export const getMatch = (id: string) => local(repo => repo.getMatch(id));
export const createMatch = async (input: CreateMatchInput) => { const match = await local(repo => repo.createMatch(input)); schedulePublicationSync(); return match; };
export const startMatch = async (id: string, setup: StartMatchInput) => { const match = await local(repo => repo.startMatch(id, setup)); schedulePublicationSync(); return match; };
export const getInnings = (id: string) => local(repo => repo.getInnings(id));
export const recordScore = (id: string, runs: number, revision?: number) => perform(id, { kind: 'SCORE', runs }, revision);
export const recordWicket = (id: string, revision?: number) => perform(id, { kind: 'WICKET' }, revision);
export const recordExtra = (id: string, kind: ExtraEventType, revision?: number) => perform(id, { kind }, revision);
export const addNewBatsman = (id: string, playerName: string, revision?: number) => perform(id, { kind: 'NEW_BATSMAN', playerName }, revision);
export const changeBowler = (id: string, playerName: string, revision?: number) => perform(id, { kind: 'CHANGE_BOWLER', playerName }, revision);
export const endInnings = (id: string, revision?: number) => perform(id, { kind: 'END_INNINGS' }, revision);
export const undoLastAction = (id: string, revision: number) => perform(id, { kind: 'UNDO' }, revision);
export const startSecondInnings = async (id: string, setup: Omit<StartMatchInput, 'battingFirstTeam'>) => { const score = await local(repo => repo.startSecondInnings(id, setup)); schedulePublicationSync(); return score; };
export const finishMatch = async (id: string, revision?: number) => { const match = await local(repo => repo.finishMatch(id, { requestId: randomUUID(), revision })); schedulePublicationSync(); return match; };
export const getTeams = () => local(repo => repo.getTeams());
export const createTeam = (name: string) => local(repo => repo.createTeam(name));
export const addTeamPlayer = (teamId: string, name: string, email = '') => local(repo => repo.addTeamPlayer(teamId, name, '', email));
export const setTeamPlayerEmail = async (playerId: string, email: string) => { await local(repo => repo.setTeamPlayerEmail(playerId, email)); schedulePublicationSync(); };
export const importLegacyMatches = async () => {
  const payload = await authRequest<{ version: number; teams: { id: string; name: string; players: { id: string; name: string }[] }[]; matches: Record<string, unknown>[] }>('/auth/migration/export');
  return local(repo => repo.importLegacy(payload));
};

export const recordDelivery = (id: string, delivery: Delivery, revision?: number) => perform(id, { kind: 'DELIVERY', delivery }, revision);
export const swapStrike = (id: string, revision?: number) => perform(id, { kind: 'SWAP_STRIKE' }, revision);
export const replaceBowler = (id: string, playerName: string, revision?: number) => perform(id, { kind: 'CHANGE_BOWLER', playerName, replacement: true }, revision);
export const reviseTarget = (id: string, overs: number, target: number | undefined, revision?: number) => perform(id, { kind: 'REVISE_TARGET', overs, target }, revision);
export const abandonMatch = (id: string, revision?: number) => perform(id, { kind: 'ABANDON' }, revision);
export const rewindDelivery = (id: string, sequence: number, revision?: number) => perform(id, { kind: 'REWIND', sequence }, revision);

export const timeOutBatter = (id: string, playerName: string, revision?: number) => perform(id, { kind: 'TIMED_OUT', playerName }, revision);

export const editDelivery = (id: string, sequence: number, delivery: Delivery, revision?: number) => perform(id, { kind: 'EDIT_DELIVERY', sequence, delivery }, revision);
