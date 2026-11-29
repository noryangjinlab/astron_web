process.env.PREVIEW_MODE='1';
process.env.SMTP_SEND_ENABLED='0';
process.env.ASTRON_DEV='1';
await import('../server/index.js');
