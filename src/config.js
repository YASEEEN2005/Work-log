import 'dotenv/config';

const REQUIRED = [
  'MONGODB_URI',
  'UPLOADTHING_TOKEN',
  'JWT_SECRET',
  'USER1_USERNAME',
  'USER1_PASSWORD',
  'USER1_NAME',
  'USER2_USERNAME',
  'USER2_PASSWORD',
  'USER2_NAME',
];

const missing = REQUIRED.filter((k) => !process.env[k] || !process.env[k].trim());
if (missing.length > 0) {
  console.error(
    `Missing required environment variable(s): ${missing.join(', ')}. ` +
      'Copy .env.example to .env and fill in all values.'
  );
  process.exit(1);
}

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error(`Invalid PORT value: ${process.env.PORT}`);
  process.exit(1);
}

export const config = {
  MONGODB_URI: process.env.MONGODB_URI.trim(),
  UPLOADTHING_TOKEN: process.env.UPLOADTHING_TOKEN.trim(),
  JWT_SECRET: process.env.JWT_SECRET.trim(),
  PORT: port,
  USERS: [
    {
      envSlot: 1,
      username: process.env.USER1_USERNAME.trim().toLowerCase(),
      password: process.env.USER1_PASSWORD,
      name: process.env.USER1_NAME.trim(),
    },
    {
      envSlot: 2,
      username: process.env.USER2_USERNAME.trim().toLowerCase(),
      password: process.env.USER2_PASSWORD,
      name: process.env.USER2_NAME.trim(),
    },
  ],
};

if (config.USERS[0].username === config.USERS[1].username) {
  console.error('USER1_USERNAME and USER2_USERNAME must be different.');
  process.exit(1);
}
