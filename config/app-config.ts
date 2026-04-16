function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value;
}

export const RECIPIENT_EMAIL = required('RECIPIENT_EMAIL');
export const SENDER_EMAIL    = required('SENDER_EMAIL');
export const SCHEDULE_CRON   = process.env['SCHEDULE_CRON'] ?? 'cron(0 12 * * ? *)';
