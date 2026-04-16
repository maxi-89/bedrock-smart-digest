// Setea las variables de entorno requeridas por config/app-config.ts
// antes de que cualquier módulo del stack se importe.
process.env['RECIPIENT_EMAIL'] = 'test@example.com';
process.env['SENDER_EMAIL']    = 'digest@example.com';
