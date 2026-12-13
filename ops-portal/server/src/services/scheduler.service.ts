import { Cohort } from '../models/Cohort';
import { Intern } from '../models/Intern';
import { Task } from '../models/Task';
import { recordAuditLog } from './audit.service';
import { sendTaskReleasedEmail } from './email.service';

export interface ProcessScheduledTasksResult {
  releasedCount: number;
  closedCount: number;
  emailsSent: number;
}

export async function processScheduledTasks(
  referenceDate: Date = new Date()
): Promise<ProcessScheduledTasksResult> {
  let releasedCount = 0;
  let closedCount = 0;
  let emailsSent = 0;

  // 1. Auto-release tasks whose releaseAt <= referenceDate and not yet notified
  const tasksToRelease = await Task.find({
    releaseAt: { $lte: referenceDate },
    $or: [{ releasedNotifiedAt: null }, { releasedNotifiedAt: { $exists: false } }, { isReleased: false }],
  });

  for (const task of tasksToRelease) {
    task.isReleased = true;
    task.releasedNotifiedAt = referenceDate;
    await task.save();
    releasedCount += 1;

    await recordAuditLog({
      actor: null,
      actorRole: 'system',
      action: 'TASK_AUTO_RELEASED',
      entityType: 'Task',
      entityId: String(task._id),
      metadata: {
        cohort: String(task.cohort),
        domain: task.domain,
        weekNumber: task.weekNumber,
        title: task.title,
      },
    });

    const cohortDoc = await Cohort.findById(task.cohort).lean();
    const cohortMatchers: Record<string, unknown>[] = [{ cohortId: task.cohort }, { cohort: String(task.cohort) }];
    if (cohortDoc?.name) {
      cohortMatchers.push({ cohort: cohortDoc.name });
    }

    const activeInterns = await Intern.find({
      $or: cohortMatchers,
      domain: task.domain,
      status: 'active',
    }).populate('user', 'name email');

    for (const intern of activeInterns) {
      const userObj = intern.user as unknown as { name?: string; email?: string } | null;
      const email = userObj?.email;
      const name = userObj?.name || 'Intern';
      if (email) {
        const sent = await sendTaskReleasedEmail({
          to: email,
          internName: name,
          weekNumber: task.weekNumber,
          title: task.title,
          dueAt: task.dueAt,
        });
        if (sent) emailsSent += 1;
      }
    }
  }

  // 2. Auto-close tasks whose dueAt < referenceDate, latePolicy === 'block_late', and closedAt is null
  const tasksToClose = await Task.find({
    dueAt: { $lt: referenceDate },
    latePolicy: 'block_late',
    $or: [{ closedAt: null }, { closedAt: { $exists: false } }],
  });

  for (const task of tasksToClose) {
    task.closedAt = referenceDate;
    await task.save();
    closedCount += 1;

    await recordAuditLog({
      actor: null,
      actorRole: 'system',
      action: 'TASK_DEADLINE_CLOSED',
      entityType: 'Task',
      entityId: String(task._id),
      metadata: {
        cohort: String(task.cohort),
        domain: task.domain,
        weekNumber: task.weekNumber,
        title: task.title,
      },
    });
  }

  return { releasedCount, closedCount, emailsSent };
}
