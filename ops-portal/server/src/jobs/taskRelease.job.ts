import cron, { ScheduledTask } from 'node-cron';
import { processScheduledTasks } from '../services/scheduler.service';

let scheduledTask: ScheduledTask | null = null;

export function startScheduler(): void {
  if (process.env.NODE_ENV === 'test' || process.env.ENABLE_CRON === 'false') {
    return;
  }
  if (scheduledTask) {
    return;
  }

  const schedule = process.env.CRON_SCHEDULE || '*/5 * * * *';
  scheduledTask = cron.schedule(schedule, async () => {
    try {
      await processScheduledTasks(new Date());
    } catch (error) {
      console.error('[TaskReleaseJob] Error running scheduled task processor:', error);
    }
  });
  console.log(`[TaskReleaseJob] Scheduler started with cron "${schedule}"`);
}

export function stopScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
