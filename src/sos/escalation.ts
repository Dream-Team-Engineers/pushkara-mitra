import type { Repository } from '../db/repository';
import type { SosResponder } from './responder';

/**
 * ADR 0015 escalation: every 15 minutes, an SOS report that no staff member has acknowledged on the
 * dashboard is sent to the responder again, marked as a reminder, from ten minutes until two hours
 * after it was made (a report made a moment ago has only just been sent). After that the reminder stops (the person has been waiting too long for this channel to be
 * the right one; the staff console still lists it). At most a handful per run, oldest first.
 */
export const SOS_REMIND_AFTER_MS = 10 * 60 * 1000;
export const SOS_REMIND_FOR_MS = 2 * 60 * 60 * 1000;
export const SOS_REMIND_MAX_PER_RUN = 20;

/** Sends the reminders; resolves to how many the responder accepted. */
export async function remindUnacknowledgedSos(
  repo: Pick<Repository, 'listUnacknowledgedSos'>,
  responder: SosResponder,
  nowMs: number,
): Promise<number> {
  const since = new Date(nowMs - SOS_REMIND_FOR_MS).toISOString();
  const until = new Date(nowMs - SOS_REMIND_AFTER_MS).toISOString();
  const open = await repo.listUnacknowledgedSos(since, until, SOS_REMIND_MAX_PER_RUN);
  const results = await Promise.all(
    open.map((row) =>
      responder({
        reference: row.id,
        category: row.category,
        createdAt: row.createdAt,
        reminder: true,
      }),
    ),
  );
  return results.filter(Boolean).length;
}
